"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BarsMark } from "@/components/BarsMark.js";
import { CloseIcon } from "@/components/icons.js";
import { titleById } from "@/content/library.js";
import { stillFor } from "@/content/stills.js";
import { titleNotes } from "@/content/titleNotes.js";
import { formatClock, formatIn, useNow } from "@/lib/clock.js";
import { icsEvent } from "@/lib/ics.js";
import { builtinLineup, channelLabel, fromUserChannel } from "@/lib/lineup.js";
import { formatRuntime } from "@/lib/manifest.js";
import { usePrefs } from "@/lib/prefs.js";
import { airingsBetween } from "@/lib/schedule.js";
import styles from "./guide.module.css";

const SLOT_MS = 30 * 60_000;
const BEFORE_MS = 30 * 60_000;
const SPAN_MS = 8 * 60 * 60_000;

const minutes = (ms) => ms / 60_000;
/** Below this a cell is under a 24 px tap target at the narrowest scale (9 px per minute, 4 px of gaps). */
const MIN_CELL_MIN = 3.5;
const watchHref = (channel) =>
  channel.kind === "user" ? `/c#${channel.payload}` : `/?ch=${channel.id}`;

function downloadIcs(channel, airing) {
  const ics = icsEvent({
    uid: airing.key,
    startMs: airing.startMs,
    endMs: airing.endMs,
    title: `${airing.item.title} on ${channelLabel(channel)}`,
    description: `Watch on MyFAST: ${new URL(watchHref(channel), location.href)}`,
    url: new URL(watchHref(channel), location.href).href,
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  a.download = `${airing.item.title.replace(/[^\w-]+/g, "-")}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Guide({ serverNowMs }) {
  const prefs = usePrefs();
  // Layout uses the server's time during hydration; clock labels wait for the viewer's time zone.
  const nowMs = useNow(15_000, serverNowMs);
  const localNowMs = useNow(15_000);
  const scrollerRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const dialogRef = useRef(null);

  const yours = prefs.myChannels.map((s) =>
    fromUserChannel(s.channel, s.payload),
  );
  const lineup = [...builtinLineup, ...yours];
  // The window only moves on half-hour boundaries, so the grid doesn't shift while you browse.
  const windowStart = Math.floor((nowMs - BEFORE_MS) / SLOT_MS) * SLOT_MS;
  const windowEnd = windowStart + SPAN_MS;
  const slots = Array.from(
    { length: SPAN_MS / SLOT_MS },
    (_, i) => windowStart + i * SLOT_MS,
  );

  const scrollToNow = (smooth) => {
    const el = scrollerRef.current;
    if (!el) return;
    const ppm =
      parseFloat(getComputedStyle(el).getPropertyValue("--ppm")) || 12;
    el.scrollTo({
      left: Math.max(0, minutes(nowMs - windowStart) * ppm - 140),
      behavior: smooth ? "smooth" : "auto",
    });
  };

  useEffect(() => {
    scrollToNow(false);
    // Only on first mount; later ticks shouldn't yank the scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selected && !dialog.open) dialog.showModal();
    if (!selected && dialog.open) dialog.close();
  }, [selected]);

  const day = localNowMs
    ? new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(localNowMs)
    : " ";

  return (
    <div className={styles.page}>
      <header className={`shell ${styles.head}`}>
        <div>
          <p className="label">TV Guide</p>
          <h1 className={`display ${styles.title}`}>What&rsquo;s on</h1>
          <p className={`tabular ${styles.day}`} suppressHydrationWarning>
            {day}
          </p>
        </div>
        <div className={styles.headActions}>
          <p className={styles.note}>
            Every channel runs on one shared clock, so everyone sees the same
            thing at the same moment. The guide is pure arithmetic on that
            clock, so it keeps working offline.
          </p>
          <button
            type="button"
            className={styles.nowButton}
            onClick={() => scrollToNow(true)}
            data-nav
          >
            <span className={styles.nowDot} aria-hidden="true" />
            Jump to now
          </button>
        </div>
      </header>

      <div
        className={styles.scroller}
        ref={scrollerRef}
        style={{ "--span": minutes(SPAN_MS) }}
        role="region"
        aria-label="Programme guide"
        tabIndex={-1}
      >
        <div className={styles.timeline} aria-hidden="true">
          <div className={styles.corner}>
            <span className="label">Channel</span>
          </div>
          <div className={styles.ticks}>
            {slots.map((t) => (
              <span
                key={t}
                className={`tabular ${styles.tick}`}
                style={{ "--at": minutes(t - windowStart) }}
                // The "now" flag sits on the ruler too: hide the label it would cover.
                data-covered={(t > nowMs - 2 * 60_000 && t - nowMs < 7 * 60_000) || undefined}
              >
                {localNowMs ? formatClock(t) : ""}
              </span>
            ))}
          </div>
        </div>

        {lineup.map((channel) => {
          const airings = airingsBetween(channel, windowStart, windowEnd);
          return (
            <section
              key={channel.id}
              className={styles.row}
              data-tint={channel.tint}
              aria-label={channelLabel(channel)}
            >
              <Link
                href={watchHref(channel)}
                className={styles.channel}
                data-nav
                data-row-header
              >
                <span className={`tabular ${styles.number}`}>
                  {channel.number}
                </span>
                <span className={styles.channelName}>{channel.name}</span>
              </Link>
              <ul className={styles.track}>
                {airings.map((a) => {
                  const from = Math.max(a.startMs, windowStart);
                  const to = Math.min(a.endMs, windowEnd);
                  const live = nowMs >= a.startMs && nowMs < a.endMs;
                  const past = a.endMs <= nowMs;
                  const still = a.item.titleId
                    ? stillFor(a.item.titleId)
                    : null;
                  // Ended programmes and slivers (clipped by the window edge) are drawn for context but kept
                  // out of focus order and the accessibility tree: there's nothing to do with them, and the
                  // ended ones sit under the sticky channel column where they'd overlap its links.
                  const sliver = !live && minutes(to - from) < MIN_CELL_MIN;
                  if (sliver || past) {
                    return (
                      <li key={a.key} className={styles.slotItem} aria-hidden="true">
                        <span
                          className={styles.cell}
                          data-state={past ? "past" : "next"}
                          style={{ "--at": minutes(from - windowStart), "--len": minutes(to - from), "--progress": 0 }}
                        >
                          {!sliver && <span className={styles.cellTitle}>{a.item.title}</span>}
                        </span>
                      </li>
                    );
                  }
                  return (
                    <li key={a.key} className={styles.slotItem}>
                      <button
                        type="button"
                        className={styles.cell}
                        data-state={live ? "live" : past ? "past" : "next"}
                        style={{
                          "--at": minutes(from - windowStart),
                          "--len": minutes(to - from),
                          "--progress": live
                            ? (nowMs - a.startMs) / (a.endMs - a.startMs)
                            : 0,
                        }}
                        onClick={() => setSelected({ channel, airing: a })}
                        data-nav
                      >
                        {live && still && (
                          <Image
                            src={still}
                            alt=""
                            fill
                            sizes="240px"
                            className={styles.cellArt}
                          />
                        )}
                        <span className={styles.cellTitle}>{a.item.title}</span>
                        <span className={`tabular ${styles.cellTime}`}>
                          {live
                            ? "On now"
                            : localNowMs
                              ? formatClock(a.startMs)
                              : ""}
                          {localNowMs && (
                            <span className="visually-hidden">
                              {live
                                ? ` until ${formatClock(a.endMs)}`
                                : ` to ${formatClock(a.endMs)}`}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        <div
          className={styles.nowLine}
          style={{ "--at": minutes(nowMs - windowStart) }}
          aria-hidden="true"
        >
          <span className="tabular">
            {localNowMs ? formatClock(localNowMs) : ""}
          </span>
        </div>
      </div>

      <div className="shell">
        <p className={styles.footnote}>
          Want your own row here? <Link href="/create">Make a channel</Link>{" "}
          from videos you host; it appears in your guide and plays for anyone
          with the link.
        </p>
      </div>

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        onClose={() => setSelected(null)}
        onClick={(e) => e.target === e.currentTarget && setSelected(null)}
        aria-labelledby="airing-title"
      >
        {selected && (
          <AiringDetails
            {...selected}
            nowMs={localNowMs ?? nowMs}
            onClose={() => setSelected(null)}
          />
        )}
      </dialog>
    </div>
  );
}

function AiringDetails({ channel, airing, nowMs, onClose }) {
  const title = airing.item.titleId ? titleById[airing.item.titleId] : null;
  const still = title ? stillFor(title.id) : null;
  const live = nowMs >= airing.startMs && nowMs < airing.endMs;
  const ended = airing.endMs <= nowMs;
  return (
    <div className={styles.details} data-tint={channel.tint}>
      <div className={styles.detailsArt}>
        {still ? (
          <Image
            src={still}
            alt=""
            fill
            sizes="(min-width: 700px) 560px, 100vw"
            placeholder="blur"
          />
        ) : (
          <BarsMark className={styles.detailsBars} stretch />
        )}
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close"
          data-nav
        >
          <CloseIcon />
        </button>
      </div>
      <div className={styles.detailsBody}>
        <p className={`label ${styles.detailsChannel}`}>
          <span className={styles.swatch} aria-hidden="true" />
          {channelLabel(channel)}
        </p>
        <h2 id="airing-title" className={`display ${styles.detailsTitle}`}>
          {airing.item.title}
        </h2>
        <p className={`tabular ${styles.detailsTime}`}>
          {formatClock(airing.startMs)}–{formatClock(airing.endMs)} ·{" "}
          {formatRuntime(airing.item.runtimeSec ?? airing.item.durationSec)} ·{" "}
          {live
            ? "on now"
            : ended
              ? "ended"
              : `starts ${formatIn(airing.startMs - nowMs)}`}
        </p>
        {title && <p className={styles.detailsLogline}>{titleNotes[title.id]?.synopsis ?? title.logline}</p>}
        {title && titleNotes[title.id]?.warnings.length > 0 && (
          <p className={styles.detailsWarnings}>
            <span className="label">Content notes</span> {titleNotes[title.id].warnings.join(" · ")}
          </p>
        )}
        <div className={styles.actions}>
          <Link
            href={watchHref(channel)}
            className={styles.primary}
            data-nav
            autoFocus
          >
            {live ? "Watch now" : `Go to ${channel.number}`}
          </Link>
          {!live && !ended && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => downloadIcs(channel, airing)}
              data-nav
            >
              Add to calendar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function GuideSkeleton() {
  return (
    <div className={styles.page} aria-busy="true">
      <header className={`shell ${styles.head}`}>
        <div>
          <p className="label">TV Guide</p>
          <h1 className={`display ${styles.title}`}>What&rsquo;s on</h1>
        </div>
      </header>
      <div className={`shell ${styles.skeleton}`} />
    </div>
  );
}
