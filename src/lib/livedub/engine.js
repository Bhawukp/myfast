/**
 * LiveDub engine: AI subtitles and dubbing for a live MyFAST channel, computed on the viewer's device.
 *
 * Instead of capturing sound as it plays (which always lags), it reads ahead: the channel's live audio
 * playlist lists every 4-second segment with its wall-clock time, so the engine decodes the programme
 * audio the player is *about* to show, transcribes it with Whisper in a worker, translates it, and has
 * the cues ready before the picture gets there. Ad spots, idents and bumpers are skipped (the shared
 * schedule says what each segment is).
 *
 * Pipeline per 8-second window:  fetch init + segments → decodeAudioData at 16 kHz → mono Float32Array
 *   → worker (Whisper) → timed cues → Translator API (Chrome, on-device) or Opus-MT in the worker
 *   → captions at the playhead, optionally spoken by speechSynthesis with the film's sound ducked.
 */
import { pieceAt } from "../live/pieces.js";
import { airingAt } from "../schedule.js";

const SAMPLE_RATE = 16000;
const WINDOW_SEGS = 2;
const LOOKAHEAD_MS = 75_000;
const POLL_MS = 4000;

export const LANGUAGES = [
  { code: "en", label: "English", native: "English" },
  { code: "hi", label: "Hindi", native: "हिन्दी" },
  { code: "es", label: "Spanish", native: "Español" },
  { code: "fr", label: "French", native: "Français" },
  { code: "de", label: "German", native: "Deutsch" },
  { code: "bn", label: "Bengali", native: "বাংলা", builtinOnly: true },
  { code: "ta", label: "Tamil", native: "தமிழ்", builtinOnly: true },
  { code: "mr", label: "Marathi", native: "मराठी", builtinOnly: true },
  { code: "ja", label: "Japanese", native: "日本語", builtinOnly: true },
  { code: "pt", label: "Portuguese", native: "Português", builtinOnly: true },
];

/** What this device can do: WebGPU, the CPU fallback, or nothing (too small to run a speech model). */
export async function detectTier() {
  if (typeof window === "undefined" || typeof Worker === "undefined" || typeof OfflineAudioContext === "undefined") {
    return { tier: "none", reason: "This browser can't run on-device AI." };
  }
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (adapter) return { tier: "webgpu" };
  } catch {
    // fall through to the CPU
  }
  const cores = navigator.hardwareConcurrency ?? 2;
  const memory = navigator.deviceMemory ?? 4;
  if (cores >= 4 && memory >= 4) return { tier: "wasm" };
  return { tier: "none", reason: "This device is too small to run a speech model smoothly." };
}

export const hasBuiltinTranslator = () => typeof window !== "undefined" && "Translator" in window;

/** Parses a live media playlist into segments with absolute URLs, init segments and wall-clock times. */
export function parsePlaylist(text, baseUrl) {
  const segs = [];
  let init = null;
  let pdt = null;
  let dur = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("#EXT-X-MAP:")) init = new URL(/URI="([^"]+)"/.exec(line)[1], baseUrl).href;
    else if (line.startsWith("#EXT-X-PROGRAM-DATE-TIME:")) pdt = Date.parse(line.slice(25));
    else if (line.startsWith("#EXTINF:")) dur = parseFloat(line.slice(8));
    else if (line && !line.startsWith("#") && pdt != null) {
      segs.push({ url: new URL(line, baseUrl).href, init, startMs: pdt, durMs: dur * 1000 });
      pdt += dur * 1000;
    }
  }
  return segs;
}

export class LiveDubEngine {
  /** @param {{ channel: object, playlistUrl: string, onChange: () => void }} o */
  constructor({ channel, playlistUrl, onChange }) {
    this.channel = channel;
    this.playlistUrl = playlistUrl;
    this.onChange = onChange;
    this.state = { status: "idle", progress: 0, device: null, model: null, error: null, target: "en", mode: "subtitles", translator: null };
    this.stats = { windows: 0, audioSec: 0, procMs: 0, words: 0, aheadMs: [], translateMs: 0 };
    this.cues = [];
    this.done = new Set();
    this.pending = new Map();
    this.inits = new Map();
    this.playheadMs = null;
    this.speaking = null;
    this.lastSpoken = null;
    this.seq = 0;
  }

  set(patch) {
    this.state = { ...this.state, ...patch };
    this.onChange();
  }

  async start({ target = "en", mode = "subtitles", tier }) {
    this.set({ status: "loading", target, mode, error: null, device: tier });
    this.worker = new Worker(new URL("./livedub.worker.js", import.meta.url), { type: "module" });
    const files = new Map();
    this.worker.onmessage = (e) => this.onWorker(e.data, files);
    this.worker.onerror = () => this.set({ status: "error", error: "The AI worker crashed. Try reloading the page." });
    this.worker.postMessage({ type: "load", device: tier });
    this.prepareTranslator(target);
  }

  async prepareTranslator(target) {
    this.builtin = null;
    if (target === "en") return this.set({ translator: null });
    const lang = LANGUAGES.find((l) => l.code === target);
    if (!lang?.builtinOnly) this.set({ translator: "Opus-MT (on-device)" });
    if (!hasBuiltinTranslator()) {
      if (lang?.builtinOnly) this.set({ status: "error", error: `${lang.label} needs Chrome's built-in translator, which isn't available here.` });
      return;
    }
    try {
      const options = { sourceLanguage: "en", targetLanguage: target };
      const availability = await window.Translator.availability(options);
      if (availability === "unavailable") {
        if (lang?.builtinOnly) this.set({ status: "error", error: `Chrome can't translate into ${lang.label} on this device.` });
        return;
      }
      // "available" is instant; a language pack still downloading takes over when it's ready.
      if (availability !== "available") this.set({ translator: `${this.state.translator ?? "Waiting"} · Chrome pack downloading` });
      const t = await window.Translator.create(options);
      if (this.state.target !== target) return t.destroy?.();
      this.builtin = t;
      this.set({ translator: "Chrome built-in (on-device)" });
    } catch {
      if (lang?.builtinOnly) this.set({ status: "error", error: `Chrome's translator couldn't start for ${lang.label}.` });
    }
  }

  onWorker(msg, files) {
    if (msg.type === "progress") {
      files.set(msg.file, { loaded: msg.status === "done" ? msg.total || 1 : msg.loaded, total: msg.total || 1 });
      let loaded = 0;
      let total = 0;
      for (const f of files.values()) {
        loaded += f.loaded;
        total += f.total;
      }
      if (this.state.status === "loading") this.set({ progress: total ? loaded / total : 0, downloadedMb: loaded / 1e6 });
    } else if (msg.type === "ready") {
      this.set({ status: "running", model: msg.model, device: msg.device });
      this.tick();
      this.timer = setInterval(() => this.tick(), POLL_MS);
    } else if (msg.type === "cues") {
      const job = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (!job) return;
      this.stats.windows++;
      this.stats.audioSec += msg.audioSec;
      this.stats.procMs += msg.ms;
      this.stats.words += msg.cues.reduce((n, c) => n + c.text.split(/\s+/).length, 0);
      if (this.playheadMs != null) this.stats.aheadMs = [...this.stats.aheadMs.slice(-19), job.startMs - this.playheadMs];
      this.addCues(msg.cues);
    } else if (msg.type === "translated") {
      const job = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      job?.resolve(msg.texts);
      this.stats.translateMs += msg.ms;
    } else if (msg.type === "error") {
      const job = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (job?.reject) job.reject(new Error(msg.message));
      else if (this.state.status === "loading") this.set({ status: "error", error: `Couldn't load the speech model (${msg.message}).` });
    }
  }

  async addCues(cues) {
    if (!cues.length) return this.onChange();
    let texts = cues.map((c) => c.text);
    if (this.state.target !== "en") {
      try {
        texts = await this.translate(texts);
      } catch {
        // Keep the English text rather than nothing.
      }
    }
    const lang = this.state.target;
    this.cues = [...this.cues, ...cues.map((c, i) => ({ ...c, original: c.text, text: texts[i], lang }))]
      .sort((a, b) => a.startMs - b.startMs)
      .filter((c) => this.playheadMs == null || c.endMs > this.playheadMs - 120_000);
    this.onChange();
  }

  async translate(texts) {
    const t0 = performance.now();
    if (this.builtin) {
      const out = await Promise.all(texts.map((t) => this.builtin.translate(t)));
      this.stats.translateMs += performance.now() - t0;
      return out;
    }
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ type: "translate", id, texts, target: this.state.target });
    });
  }

  /** Called with the picture's wall-clock time; queues the next windows of programme audio. */
  setPlayhead(ms) {
    this.playheadMs = ms;
  }

  async tick() {
    if (this.state.status !== "running" || this.playheadMs == null || this.busy) return;
    this.busy = true;
    try {
      const text = await (await fetch(this.playlistUrl, { cache: "no-store" })).text();
      // Only audio the picture hasn't reached by the time it's transcribed: start one processing time
      // (measured, padded, plus whatever is already queued) ahead of the playhead.
      const per = this.stats.windows ? this.stats.procMs / this.stats.windows : this.state.device === "webgpu" ? 2500 : 5000;
      const lead = per * 1.3 * (1 + this.pending.size) + 500;
      const segs = parsePlaylist(text, this.playlistUrl).filter(
        (s) =>
          !this.done.has(s.url + s.startMs) &&
          s.startMs + s.durMs > this.playheadMs + lead &&
          s.startMs < this.playheadMs + LOOKAHEAD_MS &&
          this.isProgramme(s),
      );
      // Group consecutive segments of the same media into windows, nearest first.
      const windows = [];
      for (const s of segs) {
        const last = windows.at(-1);
        if (last && last.segs.length < WINDOW_SEGS && last.init === s.init && Math.abs(last.endMs - s.startMs) < 50) {
          last.segs.push(s);
          last.endMs = s.startMs + s.durMs;
        } else windows.push({ init: s.init, segs: [s], startMs: s.startMs, endMs: s.startMs + s.durMs });
      }
      for (const w of windows) {
        // A short window at the very end may still grow on the next poll; wait for it.
        if (w.segs.length < WINDOW_SEGS && w === windows.at(-1)) continue;
        if (this.pending.size > 2) break;
        // Each segment is transcribed exactly once, so windows never overlap between polls.
        for (const s of w.segs) this.done.add(s.url + s.startMs);
        const audio = await this.decode(w);
        if (!audio) continue;
        const id = ++this.seq;
        this.pending.set(id, { startMs: w.startMs });
        this.worker.postMessage({ type: "transcribe", id, audio, startMs: w.startMs }, [audio.buffer]);
      }
    } catch {
      // Network hiccup: the next tick retries.
    } finally {
      this.busy = false;
    }
  }

  isProgramme(seg) {
    const mid = seg.startMs + seg.durMs / 2;
    const hit = pieceAt(airingAt(this.channel, mid), mid);
    return !hit || hit.piece.kind === "programme";
  }

  async decode(w) {
    try {
      let init = this.inits.get(w.init);
      if (!init) {
        init = fetch(w.init).then((r) => r.arrayBuffer());
        this.inits.set(w.init, init);
      }
      const parts = await Promise.all([init, ...w.segs.map((s) => fetch(s.url).then((r) => r.arrayBuffer()))]);
      const bytes = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
      let at = 0;
      for (const p of parts) {
        bytes.set(new Uint8Array(p), at);
        at += p.byteLength;
      }
      const ctx = new OfflineAudioContext(1, SAMPLE_RATE, SAMPLE_RATE);
      const buf = await ctx.decodeAudioData(bytes.buffer);
      const mono = new Float32Array(buf.length);
      for (let c = 0; c < buf.numberOfChannels; c++) {
        const data = buf.getChannelData(c);
        for (let i = 0; i < data.length; i++) mono[i] += data[i] / buf.numberOfChannels;
      }
      return mono;
    } catch {
      return null;
    }
  }

  /** The cue on screen at `ms` (wall clock of the picture). */
  cueAt(ms) {
    if (ms == null) return null;
    for (let i = this.cues.length - 1; i >= 0; i--) {
      const c = this.cues[i];
      if (c.startMs <= ms && ms < c.endMs + 400) return c;
      if (c.endMs < ms - 30_000) break;
    }
    return null;
  }

  /** Dub mode: speak each new cue in the target language and duck the film's sound under it. */
  speak(cue, video) {
    if (this.state.mode !== "dub" || !cue || cue === this.lastSpoken || typeof speechSynthesis === "undefined") return;
    this.lastSpoken = cue;
    const u = new SpeechSynthesisUtterance(cue.text);
    u.lang = cue.lang;
    const voice = speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith(cue.lang));
    if (voice) u.voice = voice;
    // Fit the line into its slot: speak faster (up to 1.6×) when the translation runs long.
    const words = cue.text.split(/\s+/).length;
    const slotSec = Math.max(0.8, (cue.endMs - cue.startMs) / 1000);
    u.rate = Math.min(1.6, Math.max(1, words / 2.6 / slotSec));
    if (video && this.duckFrom == null) {
      this.duckFrom = video.volume;
      video.volume = Math.max(0.05, video.volume * 0.25);
    }
    const restore = () => {
      if (video && this.duckFrom != null && !speechSynthesis.speaking) {
        video.volume = this.duckFrom;
        this.duckFrom = null;
      }
    };
    u.onend = () => setTimeout(restore, 150);
    u.onerror = restore;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  summary() {
    const s = this.stats;
    const ahead = s.aheadMs.length ? s.aheadMs.reduce((a, b) => a + b, 0) / s.aheadMs.length : null;
    return {
      windows: s.windows,
      rtf: s.audioSec ? s.procMs / 1000 / s.audioSec : null,
      msPerWindow: s.windows ? s.procMs / s.windows : null,
      wordsPerSec: s.procMs ? s.words / (s.procMs / 1000) : null,
      aheadSec: ahead != null ? ahead / 1000 : null,
      cues: this.cues.length,
    };
  }

  stop(video) {
    clearInterval(this.timer);
    this.worker?.terminate();
    this.builtin?.destroy?.();
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    if (video && this.duckFrom != null) video.volume = this.duckFrom;
    this.duckFrom = null;
  }
}
