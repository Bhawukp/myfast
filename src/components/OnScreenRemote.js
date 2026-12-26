"use client";

import Link from "next/link";
import { MutedIcon } from "@/components/icons.js";
import styles from "./OnScreenRemote.module.css";

/**
 * An on-screen remote for touch screens, mice and TV browsers without a number pad. Each button sends the
 * same key a real remote would (from <body>, as if the player had focus), so it drives exactly the code
 * paths the keyboard and D-pad use: digits tune, CH up/down zap, M mutes, I opens the stats.
 */
const press = (key) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));

export function OnScreenRemote() {
  return (
    <>
      <button type="button" className={styles.open} popoverTarget="remote" data-nav>
        <RemoteIcon /> On-screen remote
      </button>
      <div id="remote" popover="auto" className={styles.remote} role="group" aria-label="On-screen remote">
        <div className={styles.top}>
          <span className="label">Remote</span>
          <button type="button" className={styles.close} popoverTarget="remote" popoverTargetAction="hide" aria-label="Close remote" data-nav>
            ×
          </button>
        </div>
        <div className={styles.pad}>
          {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
            <button key={d} type="button" className={styles.key} onClick={() => press(d)} aria-label={`Digit ${d}`} data-nav>
              {d}
            </button>
          ))}
          <button type="button" className={styles.key} onClick={() => press("m")} aria-label="Mute or unmute" data-nav>
            <MutedIcon />
          </button>
          <button type="button" className={styles.key} onClick={() => press("0")} aria-label="Digit 0" data-nav>
            0
          </button>
          <button type="button" className={`${styles.key} ${styles.ok}`} onClick={() => press("Enter")} aria-label="OK, tune now" data-nav>
            OK
          </button>
        </div>
        <div className={styles.rocker}>
          <button type="button" className={styles.ch} onClick={() => press("ArrowUp")} aria-label="Channel up" data-nav>
            CH ▲
          </button>
          <button type="button" className={styles.ch} onClick={() => press("ArrowDown")} aria-label="Channel down" data-nav>
            CH ▼
          </button>
        </div>
        <div className={styles.row}>
          <button type="button" className={styles.wide} onClick={() => press("i")} data-nav>
            Info
          </button>
          <Link href="/guide" className={styles.wide} data-nav>
            Guide
          </Link>
        </div>
      </div>
    </>
  );
}

function RemoteIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="7" y="2" width="10" height="20" rx="3" />
      <circle cx="12" cy="7" r="1.5" />
      <path d="M10 12h.01M14 12h.01M10 15.5h.01M14 15.5h.01" />
    </svg>
  );
}
