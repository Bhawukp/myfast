"use client";

import { useEffect } from "react";

const SELECTOR = "[data-nav]";
const DIRS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };

function isUsable(el) {
  if (el.closest("[inert], [hidden]") || el.disabled) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}

/** Gap along the travel axis, and misalignment across it (0 when the two boxes overlap). */
function score(a, b, dir) {
  const centre = (lo, hi) => (lo + hi) / 2;
  const cross = (aLo, aHi, bLo, bHi) => (bHi < aLo ? aLo - bHi : bLo > aHi ? bLo - aHi : 0);
  let gap;
  let off;
  if (dir === "down" || dir === "up") {
    gap = dir === "down" ? b.top - a.bottom : a.top - b.bottom;
    if (dir === "down" ? centre(b.top, b.bottom) <= centre(a.top, a.bottom) : centre(b.top, b.bottom) >= centre(a.top, a.bottom)) return Infinity;
    off = cross(a.left, a.right, b.left, b.right);
  } else {
    gap = dir === "right" ? b.left - a.right : a.left - b.right;
    if (dir === "right" ? centre(b.left, b.right) <= centre(a.left, a.right) : centre(b.left, b.right) >= centre(a.left, a.right)) return Infinity;
    off = cross(a.top, a.bottom, b.top, b.bottom);
  }
  return Math.max(gap, 0) + off * 3;
}

export function findNext(from, dir) {
  const a = from.getBoundingClientRect();
  let best = null;
  let bestScore = Infinity;
  for (const el of document.querySelectorAll(SELECTOR)) {
    if (el === from || !isUsable(el)) continue;
    const s = score(a, el.getBoundingClientRect(), dir);
    if (s < bestScore) {
      bestScore = s;
      best = el;
    }
  }
  return best;
}

/**
 * D-pad / arrow-key focus movement between [data-nav] elements, by geometry rather than DOM order.
 * The player (data-nav="player") keeps ↑/↓ for changing channel; ←/→ still move focus away from it.
 */
export function SpatialNav() {
  useEffect(() => {
    const onKey = (e) => {
      const dir = DIRS[e.key];
      if (!dir || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !active.matches(SELECTOR)) return;
      if (active.dataset.nav === "player" && (dir === "up" || dir === "down")) return;
      const next = findNext(active, dir);
      if (!next) return;
      e.preventDefault();
      next.focus({ preventScroll: true });
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      next.scrollIntoView({ block: "nearest", inline: "nearest", behavior: smooth ? "smooth" : "auto" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
