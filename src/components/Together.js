"use client";

import { useRef, useState } from "react";
import styles from "./Together.module.css";

const EMOJI = [
  ["😂", "Laugh"],
  ["😮", "Wow"],
  ["❤️", "Love"],
  ["👏", "Applause"],
  ["🔥", "Fire"],
];

/**
 * Reactions: tap an emoji and it floats up over the picture. They stay on this screen (the owner chose
 * no realtime backend); watching together works because every viewer of a channel link is already on the
 * same second of the same shared clock.
 */
export function Reactions() {
  const [floats, setFloats] = useState([]);
  const id = useRef(0);
  const send = (emoji) => {
    const key = ++id.current;
    const x = 8 + ((key * 37) % 24);
    setFloats((f) => [...f.slice(-14), { key, emoji, x }]);
    setTimeout(() => setFloats((f) => f.filter((e) => e.key !== key)), 2600);
  };
  return (
    <>
      <div className={styles.floats} aria-hidden="true">
        {floats.map((f) => (
          <span key={f.key} className={styles.float} style={{ right: `${f.x}%` }}>
            {f.emoji}
          </span>
        ))}
      </div>
      <div className={styles.bar} data-controls role="group" aria-label="React">
        {EMOJI.map(([e, label]) => (
          <button key={label} type="button" className={styles.react} onClick={() => send(e)} aria-label={`React: ${label}`} data-nav>
            {e}
          </button>
        ))}
      </div>
    </>
  );
}

/** Shares the channel link. The shared clock is the sync: no host, no room, no server. */
export function WatchTogether({ url, label }) {
  const [state, setState] = useState(null);
  async function share() {
    const full = new URL(url, location.href).href;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) {
        await navigator.share({ title: `Watch ${label} with me on MyFAST`, url: full });
        return;
      }
      await navigator.clipboard.writeText(full);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <div className={styles.together}>
      <button type="button" className={styles.share} onClick={share} data-nav>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20c.4-4 3-6 6.5-6s6.1 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.3c2 .8 3.2 2.6 3.5 5.7" />
        </svg>
        Watch together
      </button>
      <p className={styles.hint} role="status">
        {state === "copied"
          ? "Link copied. Whoever opens it joins at this exact second."
          : state === "failed"
            ? "Couldn't copy. Share this page's address: it's already in sync for everyone."
            : "Send the link. Everyone who opens it is on the same second as you."}
      </p>
    </div>
  );
}
