/**
 * Ad measurement for stitched (SSAI) breaks, the way the industry does it: the player follows the
 * playhead through each spot and fires the standard VAST tracking events (impression, start, quartiles,
 * complete) as beacons. Every viewer's player does this on its own, so a spot seen in the DVR window
 * still counts once per session, and an ad blocker can't tell beacons from the stream itself.
 *
 * Beacons go to /api/beacon with navigator.sendBeacon (survives page unload) and into a small in-memory
 * log the UI can subscribe to (stats panel, Ad Lab).
 */

export const AD_EVENTS = ["impression", "start", "firstQuartile", "midpoint", "thirdQuartile", "complete"];
const THRESHOLDS = { impression: 0, start: 0, firstQuartile: 0.25, midpoint: 0.5, thirdQuartile: 0.75, complete: 0.97 };
const LOG_MAX = 60;

const fired = new Map(); // spot instance → Set of events
let log = [];
const listeners = new Set();

function emit(entry) {
  log = [...log.slice(-(LOG_MAX - 1)), entry];
  for (const l of listeners) l();
}

export function subscribeAdLog(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const getAdLog = () => log;
const EMPTY = [];
export const getServerAdLog = () => EMPTY;

/** Records a VAST event from any source (stitched spots here, or IMA/interstitial events in the Ad Lab). */
export function recordAdEvent({ source, adId, event, instance, extra }) {
  const entry = { at: Date.now(), source, adId, event, instance, ...extra };
  emit(entry);
  if (source !== "ssai") return entry;
  try {
    const body = JSON.stringify({ adId, event, instance, source, ...extra });
    if (!navigator.sendBeacon?.("/api/beacon", new Blob([body], { type: "application/json" }))) {
      fetch("/api/beacon", { method: "POST", body, keepalive: true, headers: { "Content-Type": "application/json" } }).catch(() => {});
    }
  } catch {
    // Measurement must never break playback.
  }
  return entry;
}

/**
 * Called on every playhead update while a stitched spot is on screen.
 * @param {{ channelId: string, airingKey: string, pieceIndex: number, adId: string, progress: number }} o
 */
export function trackSpot({ channelId, airingKey, pieceIndex, adId, progress }) {
  const instance = `${channelId}:${airingKey}:${pieceIndex}`;
  let done = fired.get(instance);
  if (!done) {
    done = new Set();
    fired.set(instance, done);
    if (fired.size > 200) fired.delete(fired.keys().next().value);
  }
  for (const event of AD_EVENTS) {
    if (done.has(event) || progress < THRESHOLDS[event]) continue;
    done.add(event);
    recordAdEvent({ source: "ssai", adId, event, instance, extra: { channelId } });
  }
}
