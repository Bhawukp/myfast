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
        <span aria-hidden="true">👥</span> Watch together
      </button>
      <p className={styles.hint} role="status">
        {state === "copied"
          ? "Link copied. Anyone who opens it lands on this exact second: the whole channel runs on one shared clock."
          : state === "failed"
            ? "Couldn't copy. Share this page's address: it's already in sync for everyone."
            : "Everyone on the link sees the same second. No host, no sync server."}
      </p>
    </div>
  );
}
