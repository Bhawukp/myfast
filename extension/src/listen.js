import { Segmenter, toMono16k } from "../../src/lib/livedub/core.js";

/**
 * Reads an audio track (tab capture or video.captureStream) as raw samples and calls `onWindow` with
 * 16 kHz mono windows cut at pauses. MediaStreamTrackProcessor needs no AudioWorklet, so page CSPs
 * can't get in the way. Returns a stop function.
 */
export function listen(track, onWindow) {
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader();
  const segmenter = new Segmenter({ onWindow });
  let stopped = false;
  (async () => {
    while (!stopped) {
      const { value: data, done } = await reader.read();
      if (done) break;
      const channels = [];
      for (let c = 0; c < data.numberOfChannels; c++) {
        const plane = new Float32Array(data.numberOfFrames);
        data.copyTo(plane, { planeIndex: c, format: "f32-planar" });
        channels.push(plane);
      }
      segmenter.push(toMono16k(channels, data.sampleRate), Date.now() - (data.numberOfFrames / data.sampleRate) * 1000);
      data.close();
    }
  })().catch(() => {});
  return () => {
    stopped = true;
    reader.cancel().catch(() => {});
  };
}

/** Messages are JSON, so samples travel as base64 16-bit PCM. */
export function encodePcm(samples) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 32767;
  const bytes = new Uint8Array(pcm.buffer);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function decodePcm(text) {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  const pcm = new Int16Array(bytes.buffer);
  return Float32Array.from(pcm, (v) => v / 32767);
}
