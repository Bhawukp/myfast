import { useSyncExternalStore } from "react";

/**
 * The station clock. Schedules are computed from wall time, so a device whose clock is a few
 * minutes off would see a different programme. On first use we read the server's `Date` header
 * and correct for the difference (only when it's more than a second or two, since the header has
 * one-second resolution).
 */
let offsetMs = 0;
let syncing = null;
const listeners = new Set();

export const now = () => Date.now() + offsetMs;

export function syncClock() {
  if (syncing || typeof window === "undefined") return syncing;
  syncing = (async () => {
    try {
      const sent = Date.now();
      const res = await fetch("/manifest.webmanifest", { method: "HEAD", cache: "no-store" });
      const received = Date.now();
      const server = Date.parse(res.headers.get("date") ?? "");
      if (!Number.isFinite(server)) return;
      // The header is truncated to the second, so the true server time is ~0.5 s later on average.
      const estimate = server + 500 + (received - sent) / 2;
      const diff = estimate - received;
      if (Math.abs(diff) > 1500) {
        offsetMs = diff;
        listeners.forEach((l) => l());
      }
    } catch {
      // Offline or blocked: trust the device clock.
    }
  })();
  return syncing;
}

function subscribeEvery(intervalMs) {
  return (onChange) => {
    syncClock();
    listeners.add(onChange);
    const id = setInterval(onChange, intervalMs);
    const onVisible = () => document.visibilityState === "visible" && onChange();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      listeners.delete(onChange);
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  };
}

const subscribers = new Map();

/**
 * Current station time, re-rendering every `intervalMs` (rounded to that interval so the snapshot is
 * stable between ticks). `serverNowMs` is what the server rendered with, used during hydration.
 */
export function useNow(intervalMs = 1000, serverNowMs = null) {
  if (!subscribers.has(intervalMs)) subscribers.set(intervalMs, subscribeEvery(intervalMs));
  return useSyncExternalStore(
    subscribers.get(intervalMs),
    () => Math.floor(now() / intervalMs) * intervalMs,
    () => serverNowMs,
  );
}

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hour12: false });
export const formatClock = (ms) => timeFormat.format(new Date(ms));

/** "in 7 min", "in 1 h 5 min", "now". */
export function formatIn(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min === 0) return "now";
  if (min < 60) return `in ${min} min`;
  return `in ${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}
