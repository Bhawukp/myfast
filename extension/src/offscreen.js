/**
 * The engine, in an offscreen document (it has WebGPU, workers and audio; the service worker doesn't).
 * One session at a time: audio windows in → Whisper in a worker → translation → captions out.
 */
import { detectTier, Recognizer, Translation } from "../../src/lib/livedub/core.js";
import { decodePcm, listen } from "./listen.js";

let session = null;

const send = (message) => chrome.runtime.sendMessage({ to: "background", ...message }).catch(() => {});

async function start({ tabId, source, streamId, settings }) {
  close();
  const s = { tabId, source, stats: { windows: 0, audioSec: 0, procMs: 0, lagMs: 0, dropped: 0 }, queue: [], busy: false };
  session = s;
  const patch = (p) => session === s && send({ type: "engine", tabId, patch: p });
  try {
    if (streamId) {
      s.stream = await navigator.mediaDevices.getUserMedia({
        audio: { mandatory: { chromeMediaSource: "tab", chromeMediaSourceId: streamId } },
        video: false,
      });
      // Capturing a tab mutes it: play the sound back, through a gain so a dub can duck it.
      s.audio = new AudioContext();
      s.gain = s.audio.createGain();
      s.audio.createMediaStreamSource(s.stream).connect(s.gain).connect(s.audio.destination);
    }
    const { tier, reason } = settings.model === "light" ? { tier: "wasm" } : await detectTier();
    if (tier === "none") throw new Error(reason);
    let shown = -1;
    s.recognizer = new Recognizer(new Worker("worker.js", { type: "module" }), {
      ortBase: chrome.runtime.getURL("ort/"),
      onProgress: ({ stage, ratio }) => {
        const pct = Math.floor(ratio * 100);
        if (stage === "asr" && pct !== shown) patch({ progress: (shown = pct) / 100 });
      },
    });
    s.translation = new Translation({
      target: settings.target,
      viaWorker: (texts, to) => s.recognizer.translate(texts, to),
      onState: ({ translator, error }) => patch(error ? { status: "error", error } : { translator }),
    });
    s.translation.prepare();
    const ready = await s.recognizer.load(tier);
    if (session !== s) return;
    s.ready = true;
    s.target = settings.target;
    patch({ status: "running", model: ready.model, device: ready.device });
    if (s.stream) s.unlisten = listen(s.stream.getAudioTracks()[0], (w) => enqueue(s, w));
  } catch (err) {
    if (session !== s) return;
    patch({ status: "error", error: String(err?.message ?? err) });
    close();
  }
}

function enqueue(s, window) {
  if (session !== s || !s.ready) return;
  s.queue.push(window);
  // Never fall further and further behind the picture: skip the oldest window instead.
  while (s.queue.length > 2) {
    s.queue.shift();
    s.stats.dropped++;
  }
  if (!s.busy) drain(s);
}

async function drain(s) {
  s.busy = true;
  while (session === s && s.queue.length) {
    const { audio, startMs } = s.queue.shift();
    const endMs = startMs + audio.length / 16;
    try {
      const { cues, ms, audioSec } = await s.recognizer.transcribe(audio, startMs);
      const { stats } = s;
      stats.windows++;
      stats.audioSec += audioSec;
      stats.procMs += ms;
      if (cues.length) {
        const source = cues.map((c) => c.text);
        const texts = await s.translation.run(source).catch(() => source);
        if (session !== s) return;
        stats.lagMs = Date.now() - endMs;
        send({ type: "cues", tabId: s.tabId, lang: texts === source ? "en" : s.target, cues: cues.map((c, i) => ({ text: texts[i], ms: c.endMs - c.startMs })) });
      }
      send({ type: "engine", tabId: s.tabId, patch: { stats: { ...stats } } });
    } catch (err) {
      if (session === s) send({ type: "engine", tabId: s.tabId, patch: { status: "error", error: String(err?.message ?? err) } });
    }
  }
  s.busy = false;
}

function close() {
  const s = session;
  session = null;
  if (!s) return;
  s.unlisten?.();
  s.stream?.getTracks().forEach((t) => t.stop());
  s.audio?.close();
  s.recognizer?.close();
  s.translation?.close();
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.to !== "offscreen") return;
  if (msg.type === "start") start(msg);
  else if (session && sender.tab?.id === session.tabId) {
    if (msg.type === "pcm" && session.source === "page") enqueue(session, { audio: decodePcm(msg.pcm), startMs: msg.startMs });
    if (msg.type === "duck" && session.gain) session.gain.gain.setTargetAtTime(msg.on ? 0.22 : 1, session.audio.currentTime, 0.12);
  }
});
