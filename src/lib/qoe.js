/**
 * Quality of experience, measured by the player and kept on this device: one record per tune-in with
 * startup time, rebuffers, bitrate switches, average bitrate, dropped frames and errors. The /qoe page
 * charts the last sessions. The same numbers travel to the CDN as CMCD (Common Media Client Data) on every
 * segment request, which is how a real streaming service would collect them; MyFAST stores nothing server-side.
 *
 * @typedef {{ id: string, label: string, protocol: string, url: string, startedAt: number, startupMs: number | null,
 *   rebuffers: number, rebufferMs: number, switches: number, bitrateSum: number, bitrateSamples: number,
 *   dropped: number, decoded: number, watchedSec: number, errors: string[] }} QoeSession
 */
const KEY = "myfast:qoe";
const MAX = 40;

let sessions = null;
let current = null;
let saveTimer = 0;
const listeners = new Set();

function load() {
  if (sessions) return sessions;
  try {
    sessions = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(sessions)) sessions = [];
  } catch {
    sessions = [];
  }
  return sessions;
}

function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(sessions.slice(-MAX)));
    } catch {
      // Storage full or blocked: the dashboard just shows this visit.
    }
    for (const l of listeners) l();
  }, 500);
}

export function qoeBegin({ label, protocol, url }) {
  load();
  current = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    label: String(label ?? "Custom stream").slice(0, 60),
    protocol: protocol ?? "",
    url: /^https?:/.test(url ?? "") ? url : new URL(url ?? "", location.href).href,
    startedAt: Date.now(),
    startupMs: null,
    rebuffers: 0,
    rebufferMs: 0,
    switches: 0,
    bitrateSum: 0,
    bitrateSamples: 0,
    dropped: 0,
    decoded: 0,
    watchedSec: 0,
    errors: [],
  };
  sessions.push(current);
  if (sessions.length > MAX) sessions = sessions.slice(-MAX);
  save();
  return current.id;
}

/** Applies a change to the session being watched (ignored if a newer tune-in has started). */
export function qoeUpdate(id, fn) {
  if (!current || current.id !== id) return;
  fn(current);
  save();
}

export function subscribeQoe(l) {
  listeners.add(l);
  return () => listeners.delete(l);
}
let snapshot = null;
let snapshotOf = null;
export function getQoe() {
  const list = load();
  // A fresh array only when something changed, so useSyncExternalStore stays stable.
  const sig = `${list.length}:${list.at(-1)?.watchedSec}:${list.at(-1)?.rebuffers}:${list.at(-1)?.switches}:${list.at(-1)?.startupMs}`;
  if (sig !== snapshotOf) {
    snapshot = list.map((s) => ({ ...s }));
    snapshotOf = sig;
  }
  return snapshot;
}
const NONE = [];
export const getServerQoe = () => NONE;

export function clearQoe() {
  sessions = [];
  current = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
  snapshotOf = null;
  for (const l of listeners) l();
}

/** Aggregates for the dashboard header. */
export function summarise(list) {
  const started = list.filter((s) => s.startupMs != null);
  const median = (xs) => {
    if (!xs.length) return null;
    const v = [...xs].sort((a, b) => a - b);
    const m = v.length >> 1;
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  };
  const watched = list.reduce((n, s) => n + s.watchedSec, 0);
  const stall = list.reduce((n, s) => n + s.rebufferMs, 0) / 1000;
  return {
    sessions: list.length,
    medianStartupMs: median(started.map((s) => s.startupMs)),
    p90StartupMs: started.length ? [...started.map((s) => s.startupMs)].sort((a, b) => a - b)[Math.min(started.length - 1, Math.floor(started.length * 0.9))] : null,
    rebufferRatio: watched > 0 ? stall / (watched + stall) : null,
    switchesPerHour: watched > 60 ? (list.reduce((n, s) => n + s.switches, 0) / watched) * 3600 : null,
    watchedSec: watched,
    errors: list.reduce((n, s) => n + s.errors.length, 0),
  };
}
