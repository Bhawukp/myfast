import { useSyncExternalStore } from "react";
import { CHANNEL_COOKIE, PREFS_KEY } from "@/lib/prefsKey.js";
import { validateUserChannel } from "@/lib/userChannels.js";

/**
 * @typedef {{ payload: string, channel: import("@/lib/userChannels.js").UserChannel }} SavedChannel
 * @typedef {{
 *   lastChannel: string | null, favorites: string[], soundOn: boolean, volume: number,
 *   seenSwipeHint: boolean, myChannels: SavedChannel[]
 * }} Prefs
 */

/** @type {Prefs} */
const DEFAULTS = Object.freeze({ lastChannel: null, favorites: [], soundOn: false, volume: 1, seenSwipeHint: false, myChannels: [] });
const MAX_SAVED = 20;

/** localStorage is user-editable, so saved channels are re-validated on every read. */
function sanitiseSaved(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const entry of list.slice(0, MAX_SAVED)) {
    try {
      if (typeof entry?.payload !== "string" || !entry.payload.startsWith("1.")) continue;
      out.push({ payload: entry.payload, channel: validateUserChannel(entry.channel) });
    } catch {
      // Drop anything that no longer validates.
    }
  }
  return out;
}

let cache = null;
const listeners = new Set();

function read() {
  if (cache) return cache;
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    cache = { ...DEFAULTS, ...(stored && typeof stored === "object" ? stored : {}) };
    cache.myChannels = sanitiseSaved(cache.myChannels);
    if (!Array.isArray(cache.favorites)) cache.favorites = [];
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

function subscribe(listener) {
  listeners.add(listener);
  const onStorage = (e) => {
    if (e.key !== PREFS_KEY) return;
    cache = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** @param {Partial<Prefs> | ((prev: Prefs) => Partial<Prefs>)} patch */
export function setPrefs(patch) {
  const prev = read();
  cache = { ...prev, ...(typeof patch === "function" ? patch(prev) : patch) };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(cache));
  } catch {
    // Private mode or quota: keep the in-memory copy for this session.
  }
  listeners.forEach((l) => l());
}

export function toggleFavorite(id) {
  setPrefs((p) => ({ favorites: p.favorites.includes(id) ? p.favorites.filter((f) => f !== id) : [...p.favorites, id] }));
}

export function saveUserChannel(payload, channel) {
  setPrefs((p) => ({ myChannels: [{ payload, channel }, ...p.myChannels.filter((c) => c.payload !== payload)].slice(0, MAX_SAVED) }));
}

export function removeUserChannel(payload) {
  setPrefs((p) => ({ myChannels: p.myChannels.filter((c) => c.payload !== payload) }));
}

/** @returns {Prefs} */
export function usePrefs() {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}

/** Mirrors the last built-in channel into a cookie so the server can render it on the first byte. */
export function rememberChannelCookie(id) {
  document.cookie = `${CHANNEL_COOKIE}=${encodeURIComponent(id)}; path=/; max-age=31536000; samesite=lax`;
}
