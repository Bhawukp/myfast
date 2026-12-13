import { useSyncExternalStore } from "react";
import { PREFS_KEY } from "@/lib/prefsKey.js";

/** @typedef {{ lastChannel: string | null, favorites: string[], soundOn: boolean, volume: number, seenSwipeHint: boolean }} Prefs */

/** @type {Prefs} */
const DEFAULTS = Object.freeze({ lastChannel: null, favorites: [], soundOn: false, volume: 1, seenSwipeHint: false });

let cache = null;
const listeners = new Set();

function read() {
  if (cache) return cache;
  try {
    const stored = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}");
    cache = { ...DEFAULTS, ...(stored && typeof stored === "object" ? stored : {}) };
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

/** @returns {Prefs} */
export function usePrefs() {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}
