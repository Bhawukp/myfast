import { DUB_LANGUAGES, detectTier, languageOf, Recognizer, Translation } from "@/lib/livedub/core.js";
import { speechWindows, splitCue } from "@/lib/studio/project.js";

/**
 * Subtitles (and a dub) for a whole soundtrack, on this device: Whisper → translation → text-to-speech.
 * `onStage({ label, ratio })` reports progress; `signal` cancels.
 * @returns {Promise<{ cues: object[], dubs: object[], model: string }>}
 */
export async function subtitle({ mono, target, dub, onStage, signal }) {
  const { tier, reason } = await detectTier();
  if (tier === "none") throw new Error(reason);
  const worker = new Worker(new URL("../../../lib/livedub/livedub.worker.js", import.meta.url), { type: "module" });
  let stage = "Getting the speech model (first time only)";
  const recognizer = new Recognizer(worker, { onProgress: ({ ratio }) => onStage({ label: stage, ratio }) });
  let translation = null;
  const stop = () => recognizer.close();
  signal.addEventListener("abort", stop, { once: true });
  try {
    onStage({ label: stage, ratio: 0 });
    const { model } = await recognizer.load(tier);
    stage = "Getting the translation model (first time only)";
    let problem = null;
    translation = new Translation({ target, viaWorker: (texts, to) => recognizer.translate(texts, to), onState: ({ error }) => (problem = error ?? problem) });
    const ready = translation.prepare();
    if (languageOf(target)?.builtinOnly) await ready;
    if (problem) throw new Error(problem);

    const phrases = [];
    const windows = speechWindows(mono);
    for (const [i, w] of windows.entries()) {
      onStage({ label: "Listening to the video", ratio: i / windows.length });
      const { cues } = await recognizer.transcribe(mono.slice(w.from, w.to), (w.from / 16000) * 1000);
      if (cues.length) {
        const texts = await translation.run(cues.map((c) => c.text));
        cues.forEach((c, k) => phrases.push({ start: c.startMs / 1000, end: c.endMs / 1000, text: texts[k] }));
      }
    }
    if (!phrases.length) throw new Error("No speech found. LiveDub understands English speech; music and effects are skipped.");

    const dubs = [];
    if (dub && DUB_LANGUAGES.includes(target)) {
      stage = "Getting the voice model (first time only)";
      let free = 0;
      for (const [i, p] of phrases.entries()) {
        onStage({ label: "Recording the dub", ratio: i / phrases.length });
        const start = Math.max(p.start, free);
        const room = Math.max(1, (phrases[i + 1]?.start ?? p.end + 2) - start);
        let line = await recognizer.speak(p.text, target, { device: tier });
        const length = line.audio.length / line.rate;
        // Too long for its slot: say it again, faster, rather than talk over the next line.
        if (length > room * 1.05) line = await recognizer.speak(p.text, target, { device: tier, speed: Math.min(1.6, (1.05 * length) / room) });
        free = start + line.audio.length / line.rate + 0.05;
        dubs.push({ start, end: start + line.audio.length / line.rate, rate: line.rate, channels: [line.audio] });
      }
    }
    return { cues: phrases.flatMap((p) => splitCue(p)), dubs, model };
  } catch (err) {
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    throw err;
  } finally {
    signal.removeEventListener("abort", stop);
    translation?.close();
    recognizer.close();
  }
}
