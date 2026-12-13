"use client";

import { useSyncExternalStore } from "react";
import styles from "./Clock.module.css";

function subscribe(onTick) {
  const id = setInterval(onTick, 1000);
  return () => clearInterval(id);
}

const nowSecond = () => Math.floor(Date.now() / 1000);
const serverSnapshot = () => null;

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const zoneFormat = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" });

/** Station clock. Rendered only on the client, so server HTML never shows a stale time. */
export function Clock({ className }) {
  const second = useSyncExternalStore(subscribe, nowSecond, serverSnapshot);
  const date = second == null ? null : new Date(second * 1000);
  const zone = date ? zoneFormat.formatToParts(date).find((p) => p.type === "timeZoneName")?.value : "";

  return (
    <time className={`${styles.clock} ${className ?? ""}`} dateTime={date?.toISOString()} suppressHydrationWarning>
      <span className={`tabular ${styles.time}`}>
        {date ? timeFormat.format(date) : "--:--:--"}
      </span>{" "}
      <span className="label">{zone}</span>
    </time>
  );
}
