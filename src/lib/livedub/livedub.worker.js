/**
 * LiveDub's AI worker: speech-to-text (Whisper) and fallback translation (Opus-MT), on the viewer's device.
 * Nothing leaves the browser except the one-time model download from the Hugging Face CDN, which the
 * browser caches. Runs on WebGPU when available, otherwise WebAssembly on the CPU.
 *
 * Messages in:  { type: "load", device, ortBase? } (ortBase: where ONNX Runtime's wasm is, if not the CDN) · { type: "transcribe", id, audio, startMs } · { type: "translate", id, texts, target }
 * Messages out: { type: "progress", ... } · { type: "ready", model, device } · { type: "cues", id, cues, ms }
 *               { type: "translated", id, texts, ms } · { type: "error", id?, message }
 */
import { env, pipeline } from "@huggingface/transformers";
import { isBelievable, tidy } from "./core.js";

env.allowLocalModels = false;

export const ASR_MODELS = {
  // The official transformers.js WebGPU Whisper setup: fp32 encoder, 4-bit decoder.
  webgpu: { model: "onnx-community/whisper-base", dtype: { encoder_model: "fp32", decoder_model_merged: "q4" }, label: "Whisper base" },
  wasm: { model: "Xenova/whisper-tiny.en", dtype: "q8", label: "Whisper tiny.en" },
};
const OPUS = { hi: "Xenova/opus-mt-en-hi", es: "Xenova/opus-mt-en-es", fr: "Xenova/opus-mt-en-fr", de: "Xenova/opus-mt-en-de" };

let asr = null;
let asrInfo = null;
const translators = new Map();

const progress = (stage) => (p) => {
  if (p.status === "progress" || p.status === "done") {
    self.postMessage({ type: "progress", stage, file: p.file, loaded: p.loaded ?? 0, total: p.total ?? 0, status: p.status });
  }
};

/** Whisper's usual noise on music and silence; never worth a caption. */
const NOISE = /^(\s*[([♪].*[)\]♪]\s*|\s*(thank you\.?|thanks for watching!?|you|\.+|-+)\s*)$/i;

async function load(device) {
  const pick = ASR_MODELS[device] ?? ASR_MODELS.wasm;
  try {
    asr = await pipeline("automatic-speech-recognition", pick.model, { device, dtype: pick.dtype, progress_callback: progress("asr") });
    asrInfo = { model: pick.label, device };
  } catch (err) {
    if (device !== "webgpu") throw err;
    // Some GPUs advertise WebGPU but can't run the model: fall back to the CPU.
    return load("wasm");
  }
  // Warm up so the first real window isn't slowed by shader compilation.
  await asr(new Float32Array(16000), { return_timestamps: true });
  self.postMessage({ type: "ready", ...asrInfo });
}

async function transcribe({ id, audio, startMs }) {
  const t0 = performance.now();
  const options = { return_timestamps: true, chunk_length_s: 30 };
  if (!asrInfo.model.endsWith(".en")) Object.assign(options, { language: "en", task: "transcribe" });
  const out = await asr(audio, options);
  const seconds = audio.length / 16000;
  const cues = [];
  for (const c of out.chunks ?? []) {
    const text = c.text.trim();
    if (!text || NOISE.test(text) || !isBelievable(text)) continue;
    const [from, to] = c.timestamp;
    const startSec = Math.max(0, from ?? 0);
    const endSec = Math.min(seconds, to ?? Math.min(seconds, startSec + 3));
    if (endSec <= startSec) continue;
    cues.push({ startMs: startMs + startSec * 1000, endMs: startMs + endSec * 1000, text });
  }
  self.postMessage({ type: "cues", id, cues, ms: performance.now() - t0, audioSec: seconds });
}

async function translate({ id, texts, target }) {
  const t0 = performance.now();
  let t = translators.get(target);
  if (!t) {
    if (!OPUS[target]) throw new Error(`no on-device model for ${target}`);
    t = pipeline("translation", OPUS[target], { dtype: "q8", progress_callback: progress(`translate-${target}`) });
    translators.set(target, t);
  }
  const pipe = await t;
  // One line at a time: padding a batch makes these small models ramble after the shorter lines.
  const out = [];
  for (const text of texts) {
    const [{ translation_text }] = await pipe(text, { max_new_tokens: Math.min(200, 24 + text.length) });
    out.push(tidy(translation_text) || text);
  }
  self.postMessage({ type: "translated", id, texts: out, ms: performance.now() - t0 });
}

/** Supertonic TTS 2 (OpenRAIL-M): the languages it speaks. Used by Creator Studio, where a dub must be real audio. */
const TTS = "onnx-community/Supertonic-TTS-2-ONNX";
let tts = null;
let voice = null;

async function speak({ id, text, lang, voiceId, speed, device }) {
  tts ??= pipeline("text-to-speech", TTS, { device: device === "webgpu" ? "webgpu" : "wasm", progress_callback: progress("tts") }).catch((err) => {
    tts = null;
    throw err;
  });
  const pipe = await tts;
  if (voice?.id !== voiceId) {
    const res = await fetch(`https://huggingface.co/${TTS}/resolve/main/voices/${voiceId}.bin`);
    voice = { id: voiceId, data: new Float32Array(await res.arrayBuffer()) };
  }
  const out = await pipe(`<${lang}>${text}</${lang}>`, { speaker_embeddings: voice.data, num_inference_steps: 5, speed });
  self.postMessage({ type: "spoken", id, audio: out.audio, rate: out.sampling_rate });
}

// One job at a time: the model isn't re-entrant, and order keeps the nearest window first.
let queue = Promise.resolve();
self.onmessage = (e) => {
  const msg = e.data;
  queue = queue.then(async () => {
    try {
      if (msg.type === "load") {
        // Browser extensions may not run remote code, so they ship the runtime and point here.
        if (msg.ortBase) {
          const file = `${msg.ortBase}ort-wasm-simd-threaded.asyncify`;
          env.useWasmCache = false;
          env.backends.onnx.wasm.wasmPaths = { mjs: `${file}.mjs`, wasm: `${file}.wasm` };
        }
        await load(msg.device);
      }
      else if (msg.type === "transcribe") await transcribe(msg);
      else if (msg.type === "translate") await translate(msg);
      else if (msg.type === "speak") await speak(msg);
    } catch (err) {
      self.postMessage({ type: "error", id: msg.id, message: String(err?.message ?? err) });
    }
  });
};
