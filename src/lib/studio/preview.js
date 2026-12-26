/**
 * Plays a Studio project live on a canvas. Real <video> elements supply picture and sound, and the output
 * clock hops between the source and its breaks exactly as the export will lay them out.
 */
import { drawFrame } from "./render.js";
import { duckGain, locate, PRESETS } from "./project.js";

export class PreviewPlayer {
  constructor(canvas, { onTime, onPlaying }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.scratch = document.createElement("canvas");
    this.onTime = onTime;
    this.onPlaying = onPlaying;
    this.t = 0;
    this.playing = false;
    this.media = new Map(); // "source" and clip ids → <video>
    this.images = new Map();
    this.dubs = [];
    this.state = null;
    this.reportedAt = 0;
    this.loop = (now) => {
      this.raf = requestAnimationFrame(this.loop);
      const dt = Math.min(0.1, (now - (this.lastNow ?? now)) / 1000);
      this.lastNow = now;
      if (this.playing) this.advance(dt);
      if (this.playing || this.dirty) this.draw();
      if (this.playing && now - this.reportedAt > 80) {
        this.reportedAt = now;
        this.onTime(this.t);
      }
    };
    this.raf = requestAnimationFrame(this.loop);
  }

  addMedia(id, url) {
    if (this.media.has(id)) this.removeMedia(id);
    const v = document.createElement("video");
    v.src = url;
    v.playsInline = true;
    v.preload = "auto";
    for (const e of ["seeked", "loadeddata"]) v.addEventListener(e, () => (this.dirty = true));
    this.media.set(id, v);
  }

  removeMedia(id) {
    const v = this.media.get(id);
    v?.pause();
    v?.removeAttribute("src");
    this.media.delete(id);
  }

  /** New project, timeline or analysis: keep the playhead on the same moment. */
  update({ project, timeline, focus, dubs }) {
    this.state = { project, timeline, focus };
    this.dubs = dubs;
    const { width, height } = PRESETS[project.preset];
    if (this.canvas.width !== width || this.canvas.height !== height) {
      Object.assign(this.canvas, { width, height });
      Object.assign(this.scratch, { width: Math.round(width / 24), height: Math.round(height / 24) });
    }
    this.t = Math.min(this.t, timeline.durationSec);
    if (!this.playing) this.sync();
    this.dirty = true;
  }

  mediaFor(piece) {
    if (piece.kind === "source") return this.media.get("source");
    return piece.kind === "break" && piece.item.kind === "clip" ? this.media.get(piece.item.fileId) : null;
  }

  sync() {
    const at = this.state && locate(this.state.timeline, this.t);
    if (!at) return;
    const v = this.mediaFor(at.piece);
    const want = (at.piece.from ?? 0) + at.into;
    if (v && Math.abs(v.currentTime - want) > 0.02) v.currentTime = want;
  }

  advance(dt) {
    const { timeline } = this.state;
    const at = locate(timeline, this.t);
    const { piece, into } = at;
    const v = this.mediaFor(piece);
    if (at.index !== this.index) {
      this.index = at.index;
      for (const other of this.media.values()) if (other !== v) other.pause();
      if (v) v.currentTime = (piece.from ?? 0) + into;
    }
    if (v) {
      if (v.paused && !v.ended) v.play().catch(() => {});
      const inside = v.currentTime - (piece.from ?? 0);
      this.t = v.ended || inside >= piece.durationSec - 0.03 ? piece.start + piece.durationSec + 0.001 : piece.start + Math.max(0, inside);
      if (piece.kind === "source") this.playDubs(v);
    } else this.t += dt;
    if (this.t >= timeline.durationSec) {
      this.t = 0;
      this.pause();
      this.sync();
      this.onTime(0);
    }
  }

  playDubs(v) {
    v.volume = duckGain(this.dubs, v.currentTime);
    const d = this.dubs.find((x) => v.currentTime >= x.start && v.currentTime < x.start + 0.25);
    if (!d || this.speaking?.dub === d) return;
    this.hush();
    this.audio ??= new AudioContext();
    const buffer = this.audio.createBuffer(1, d.channels[0].length, d.rate);
    buffer.copyToChannel(d.channels[0], 0);
    const node = this.audio.createBufferSource();
    node.buffer = buffer;
    node.connect(this.audio.destination);
    node.start();
    this.speaking = { dub: d, node };
  }

  hush() {
    try {
      this.speaking?.node.stop();
    } catch {
      // already finished
    }
    this.speaking = null;
  }

  draw() {
    this.dirty = false;
    const { project, timeline, focus } = this.state ?? {};
    if (!project) return;
    const at = locate(timeline, this.t);
    const v = at && this.mediaFor(at.piece);
    drawFrame(this.ctx, this.canvas.width, this.canvas.height, { project, at, frame: v?.readyState >= 2 ? v : null, images: this.images, scratch: this.scratch, focus });
  }

  play() {
    this.playing = true;
    this.index = -1;
    this.onPlaying(true);
  }

  pause() {
    this.playing = false;
    this.hush();
    for (const v of this.media.values()) v.pause();
    this.onPlaying(false);
  }

  seek(t) {
    this.t = Math.max(0, Math.min(t, (this.state?.timeline.durationSec ?? 0) - 0.01));
    this.index = -1;
    this.hush();
    this.sync();
    this.dirty = true;
    this.onTime(this.t);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.pause();
    for (const id of [...this.media.keys()]) this.removeMedia(id);
    this.audio?.close();
  }
}
