"use client";

import { useNow } from "@/lib/clock.js";
import styles from "./Clock.module.css";

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
const zoneFormat = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" });

/** Station clock (server-corrected). Rendered only on the client, so server HTML never shows a stale time. */
export function Clock({ className }) {
  const ms = useNow(1000);
  const date = ms == null ? null : new Date(ms);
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
