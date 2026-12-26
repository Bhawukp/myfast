/**
 * livedub-core: the parts of LiveDub shared by the web app, the browser extension (extension/) and the
 * Creator Studio. No "@/" imports and no app knowledge, so it bundles anywhere and tests in Node.
 */

export const SAMPLE_RATE = 16000;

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
/** Languages the text-to-speech model can speak into a file (Creator Studio's dub track). */
export const DUB_LANGUAGES = ["en", "es", "fr", "pt"];
export const languageOf = (code) => LANGUAGES.find((l) => l.code === code);

/** What this device can do: WebGPU, the CPU fallback, or nothing (too small to run a speech model). */
export async function detectTier() {
  if (typeof window === "undefined" || typeof Worker === "undefined" || typeof OfflineAudioContext === "undefined") {
    return { tier: "none", reason: "This browser can't run on-device AI." };
  }
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    // A software "GPU" (no driver, remote desktop) is slower than the small CPU model.
    const software = adapter?.info?.isFallbackAdapter || adapter?.isFallbackAdapter || /swiftshader|llvmpipe|basic render/i.test(`${adapter?.info?.architecture} ${adapter?.info?.description}`);
    if (adapter && !software) return { tier: "webgpu" };
  } catch {
    // fall through to the CPU
  }
  const cores = navigator.hardwareConcurrency ?? 2;
  const memory = navigator.deviceMemory ?? 4;
  if (cores >= 4 && memory >= 4) return { tier: "wasm" };
  return { tier: "none", reason: "This device is too small to run a speech model smoothly." };
}

export const hasBuiltinTranslator = () => typeof self !== "undefined" && "Translator" in self;

/**
 * Starts downloading Chrome's language pack for `target`. Chrome only allows it straight from a click, so
 * call this first thing in a click handler; `Translation` picks the pack up once it has arrived.
 */
export function requestLanguagePack(target) {
  if (target === "en" || !hasBuiltinTranslator()) return;
  self.Translator.create({ sourceLanguage: "en", targetLanguage: target }).then(
    (t) => t.destroy?.(),
    () => {},
  );
}

/**
 * Chooses how to translate English into `target`: Chrome's built-in Translator when it's ready, the
 * worker's Opus-MT model until then (or for good, where Chrome has no translator).
 * `onState` receives { translator } labels and { error } when a language can't be served at all.
 */
export class Translation {
  constructor({ target, viaWorker, onState = () => {} }) {
    this.target = target;
    this.viaWorker = viaWorker;
    this.onState = onState;
    this.builtin = null;
    this.closed = false;
  }

  async prepare() {
    const { target } = this;
    if (target === "en") return this.onState({ translator: null });
    const lang = languageOf(target);
    const fallback = lang?.builtinOnly ? null : "Opus-MT (on-device)";
    this.onState({ translator: fallback ?? "Chrome built-in, starting" });
    const fail = (text) => !fallback && this.onState({ error: text });
    if (!hasBuiltinTranslator()) return fail(`${lang.label} needs Chrome's built-in translator, which isn't available here.`);
    try {
      const options = { sourceLanguage: "en", targetLanguage: target };
      const availability = await self.Translator.availability(options);
      if (availability === "unavailable") return fail(`Chrome can't translate into ${lang.label} on this device.`);
      // "available" is instant; a language pack still downloading takes over when it's ready.
      let t = null;
      if (availability !== "available") {
        this.onState({ translator: `${fallback ? `${fallback} · ` : ""}Chrome pack downloading` });
        t = await this.awaitPack(options);
      } else t = await self.Translator.create(options);
      if (!t) return;
      if (this.closed) return t.destroy?.();
      this.builtin = t;
      this.onState({ translator: "Chrome built-in (on-device)" });
    } catch {
      fail(`Chrome's translator couldn't start for ${lang.label}.`);
    }
  }

  /** Asks for the pack; where that isn't allowed (no click), waits for one requested elsewhere to land. */
  async awaitPack(options) {
    try {
      return await self.Translator.create(options);
    } catch {
      while (!this.closed) {
        await new Promise((r) => setTimeout(r, 4000));
        if ((await self.Translator.availability(options)) === "available") return self.Translator.create(options);
      }
      return null;
    }
  }

  async run(texts) {
    if (this.target === "en" || !texts.length) return texts;
    if (this.builtin) return Promise.all(texts.map((t) => this.builtin.translate(t)));
    if (languageOf(this.target)?.builtinOnly) throw new Error("The translator isn't ready yet.");
    return this.viaWorker(texts, this.target);
  }

  close() {
    this.closed = true;
    this.builtin?.destroy?.();
    this.builtin = null;
  }
}

/** A promise API over the AI worker (livedub.worker.js): load once, then transcribe and translate. */
export class Recognizer {
  constructor(worker, { onProgress = () => {}, ortBase = null } = {}) {
    this.worker = worker;
    this.ortBase = ortBase;
    this.jobs = new Map();
    this.seq = 0;
    this.files = new Map();
    this.failAll = (message) => {
      for (const job of this.jobs.values()) job.reject(new Error(message));
      this.jobs.clear();
    };
    worker.onmessage = ({ data: msg }) => {
      if (msg.type === "progress") {
        this.files.set(msg.file, { loaded: msg.status === "done" ? msg.total || 1 : msg.loaded, total: msg.total || 1 });
        let loaded = 0;
        let total = 0;
        for (const f of this.files.values()) {
          loaded += f.loaded;
          total += f.total;
        }
        return onProgress({ stage: msg.stage, ratio: total ? loaded / total : 0 });
      }
      const id = msg.type === "ready" ? "load" : (msg.id ?? "load");
      const job = this.jobs.get(id);
      if (!job) return;
      this.jobs.delete(id);
      if (msg.type === "error") job.reject(new Error(msg.message));
      else job.resolve(msg);
    };
    worker.onerror = () => this.failAll("The AI worker crashed.");
  }

  call(id, message, transfer) {
    return new Promise((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage(message, transfer ?? []);
    });
  }

  load(device) {
    return this.call("load", { type: "load", device, ortBase: this.ortBase });
  }

  /** @returns {Promise<{ cues: { startMs: number, endMs: number, text: string }[], ms: number, audioSec: number }>} */
  transcribe(audio, startMs = 0) {
    const id = ++this.seq;
    return this.call(id, { type: "transcribe", id, audio, startMs }, [audio.buffer]);
  }

  async translate(texts, target) {
    const id = ++this.seq;
    return (await this.call(id, { type: "translate", id, texts, target })).texts;
  }

  /** Speaks a line with the text-to-speech model. @returns {Promise<{ audio: Float32Array, rate: number }>} */
  speak(text, lang, { voiceId = "F1", speed = 1.05, device = "wasm" } = {}) {
    const id = ++this.seq;
    return this.call(id, { type: "speak", id, text, lang, voiceId, speed, device });
  }

  close() {
    this.failAll("LiveDub stopped.");
    this.worker.terminate();
  }
}

/** How fast to speak a line so it fits its slot: natural when there's room, at most 1.6×. */
export function speechRate(text, slotMs) {
  const words = text.trim().split(/\s+/).length;
  return Math.min(1.6, Math.max(1, words / 2.6 / Math.max(0.8, slotMs / 1000)));
}

/** Averages interleaved or planar channels to mono and resamples to 16 kHz (box filter: fine for speech). */
export function toMono16k(channels, sampleRate) {
  const length = channels[0]?.length ?? 0;
  const ratio = sampleRate / SAMPLE_RATE;
  const out = new Float32Array(Math.floor(length / ratio));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * ratio);
    const to = Math.max(from + 1, Math.min(length, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (const ch of channels) for (let j = from; j < to; j++) sum += ch[j];
    out[i] = sum / ((to - from) * channels.length);
  }
  return out;
}

export function rms(samples, from = 0, to = samples.length) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += samples[i] * samples[i];
  return to > from ? Math.sqrt(sum / (to - from)) : 0;
}

const FRAME = 480; // 30 ms

/**
 * Cuts a live 16 kHz stream into windows for Whisper: ends one at a pause (so words aren't split) once it's
 * at least `minSec` long, or at `maxSec` regardless. Silent windows are dropped, which saves the GPU and
 * avoids Whisper's habit of inventing words for silence.
 */
export class Segmenter {
  constructor({ minSec = 2, maxSec = 7, pauseMs = 270, silence = 0.006, onWindow }) {
    Object.assign(this, { minSec, maxSec, pauseMs, silence, onWindow });
    this.buffer = new Float32Array(Math.ceil((maxSec + 1) * SAMPLE_RATE));
    this.length = 0;
    this.scanned = 0;
    this.quietMs = 0;
    this.voiced = 0;
    this.startMs = null;
  }

  /** @param {Float32Array} samples @param {number} atMs time of the first sample, on any steady clock */
  push(samples, atMs) {
    let offset = 0;
    while (offset < samples.length) {
      this.startMs ??= atMs + (offset / SAMPLE_RATE) * 1000;
      const room = Math.min(samples.length - offset, FRAME - (this.length - this.scanned));
      this.buffer.set(samples.subarray(offset, offset + room), this.length);
      this.length += room;
      offset += room;
      if (this.length - this.scanned < FRAME) return;
      const loud = rms(this.buffer, this.scanned, this.length) > this.silence;
      this.scanned = this.length;
      this.quietMs = loud ? 0 : this.quietMs + 30;
      if (loud) this.voiced++;
      const sec = this.length / SAMPLE_RATE;
      if ((sec >= this.minSec && this.quietMs >= this.pauseMs) || sec >= this.maxSec) this.flush();
    }
  }

  flush() {
    const audio = this.buffer.slice(0, this.length);
    const { startMs, voiced } = this;
    this.length = 0;
    this.scanned = 0;
    this.quietMs = 0;
    this.voiced = 0;
    this.startMs = null;
    // At least 0.25 s of sound, or there's nothing to transcribe.
    if (voiced * 30 >= 250) this.onWindow({ audio, startMs });
  }
}

/** Small translation models can get stuck ("Tom........", "dododo…"): cuts runs back to what was meant. */
export function tidy(text) {
  return text
    .replace(/[.!?…।]{4,}/gu, (run) => (/^\.+$/.test(run) ? "…" : run[0]))
    .replace(/([\p{L}\p{M}]{1,6}?)\1{3,}[\p{L}\p{M}]*/gu, "$1")
    .replace(/((?:\S+\s+){1,4}?)\1{3,}/gu, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whisper repeats itself on music and noise ("you you you", one line looping). Keeps only believable text. */
export function isBelievable(text) {
  const words = text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  if (!words.length) return false;
  if (words.length >= 6 && new Set(words).size / words.length < 0.34) return false;
  return true;
}
