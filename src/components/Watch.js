"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Player } from "@/components/Player.js";
import { channels } from "@/content/channels.js";
import { LICENCES, titleById } from "@/content/library.js";
import { preferredStream } from "@/lib/channels.js";
import { formatRuntime } from "@/lib/manifest.js";
import styles from "./Watch.module.css";

const CUSTOM_ID = "custom";

const SHORTCUTS = [
  [["↑", "↓"], "Change channel"],
  [["K"], "Play / pause"],
  [["M"], "Sound on / off"],
  [["F"], "Full screen"],
];

function subscribeToLocation(onChange) {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

/** A `?src=` stream URL to preview (http/https only), e.g. a title packaged with media:package. */
function useCustomSource() {
  const raw = useSyncExternalStore(
    subscribeToLocation,
    () => new URLSearchParams(window.location.search).get("src"),
    () => null,
  );
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return { url: url.href, host: url.host, protocol: /\.m3u8($|\?)/.test(url.pathname) ? "hls" : "dash" };
  } catch {
    return null;
  }
}

function programmeFor(channel) {
  const title = titleById[channel.playlist[0]];
  return { title, stream: preferredStream(title), upNext: channel.playlist.slice(1).map((id) => titleById[id]) };
}

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export function Watch() {
  const custom = useCustomSource();
  const [selectedId, setSelectedId] = useState(null);
  const activeId = selectedId ?? (custom ? CUSTOM_ID : channels[0].id);
  const lineupIds = [...(custom ? [CUSTOM_ID] : []), ...channels.map((c) => c.id)];

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const step = e.key === "ArrowUp" || e.key === "PageUp" ? -1 : e.key === "ArrowDown" || e.key === "PageDown" ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      const i = lineupIds.indexOf(activeId);
      setSelectedId(lineupIds[(i + step + lineupIds.length) % lineupIds.length]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const channel = channels.find((c) => c.id === activeId);
  const programme = channel ? programmeFor(channel) : null;
  const src = channel ? programme.stream?.url : custom?.url;
  const protocol = channel ? programme.stream?.protocol : custom?.protocol;

  return (
    <div className={`shell ${styles.layout}`}>
      <section className={styles.stage} aria-label="Player">
        <Player
          src={src}
          protocol={protocol}
          tuningLabel={channel ? `${channel.number} ${channel.name}` : custom?.host}
          overlay={channel && <LowerThird key={channel.id} channel={channel} title={programme.title} />}
        />
      </section>

      <section className={styles.info} aria-label="Programme details">
        {channel ? <NowPlaying channel={channel} programme={programme} /> : <CustomDetails custom={custom} />}
      </section>

      <aside className={styles.lineup} aria-labelledby="lineup-heading">
        <div className={styles.lineupHead}>
          <h2 id="lineup-heading" className="label">
            Channels
          </h2>
        </div>
        <ul className={styles.channelList}>
          {custom && (
            <li>
              <button
                type="button"
                className={styles.channel}
                aria-current={activeId === CUSTOM_ID ? "true" : undefined}
                onClick={() => setSelectedId(CUSTOM_ID)}
              >
                <span className={`tabular ${styles.number}`}>SRC</span>
                <span className={styles.channelText}>
                  <span className={styles.channelName}>Custom source</span>
                  <span className={styles.channelNow}>{custom.host}</span>
                </span>
              </button>
            </li>
          )}
          {channels.map((c) => {
            const now = titleById[c.playlist[0]];
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={styles.channel}
                  data-tint={c.tint}
                  aria-current={activeId === c.id ? "true" : undefined}
                  onClick={() => setSelectedId(c.id)}
                >
                  <span className={`tabular ${styles.number}`}>{c.number}</span>
                  <span className={styles.channelText}>
                    <span className={styles.channelName}>{c.name}</span>
                    <span className={styles.channelNow}>
                      <span className="visually-hidden">Now: </span>
                      {now.title}
                    </span>
                  </span>
                  <span className={`label ${styles.callSign}`}>{c.callSign}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <dl className={styles.shortcuts}>
          {SHORTCUTS.map(([keys, action]) => (
            <div key={action}>
              <dt>
                {keys.map((k) => (
                  <kbd key={k}>{k}</kbd>
                ))}
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
}

function LowerThird({ channel, title }) {
  return (
    <div className={styles.lowerThird} data-tint={channel.tint} aria-hidden="true">
      <span className={`tabular ${styles.ltNumber}`}>{channel.number}</span>
      <span className={styles.ltBody}>
        <span className={`label ${styles.ltChannel}`}>{channel.name}</span>
        <span className={styles.ltTitle}>{title.title}</span>
      </span>
    </div>
  );
}

function NowPlaying({ channel, programme }) {
  const { title, upNext } = programme;
  const licence = LICENCES[title.licence];
  return (
    <div className={styles.details} data-tint={channel.tint}>
      <p className={`label ${styles.onChannel}`}>
        <span className={styles.swatch} aria-hidden="true" />
        Now on {channel.number} · {channel.name}
      </p>
      <h1 className={`display ${styles.title}`}>{title.title}</h1>
      <p className={styles.logline}>{title.logline}</p>
      <dl className={styles.meta}>
        <div>
          <dt className="label">Year</dt>
          <dd className="tabular">{title.year}</dd>
        </div>
        <div>
          <dt className="label">Director</dt>
          <dd>{title.director}</dd>
        </div>
        <div>
          <dt className="label">Runtime</dt>
          <dd className="tabular">{formatRuntime(title.runtimeSec)}</dd>
        </div>
        <div>
          <dt className="label">Genre</dt>
          <dd>{title.genres.join(" / ")}</dd>
        </div>
      </dl>
      <p className={styles.credit}>
        {title.attribution} ·{" "}
        <a href={licence.url} rel="license noopener noreferrer" target="_blank">
          {licence.label}
        </a>{" "}
        ·{" "}
        <a href={title.sourceUrl} rel="noopener noreferrer" target="_blank">
          Source
        </a>
      </p>

      {upNext.length > 0 && (
        <div className={styles.upNext}>
          <h2 className="label">Up next on {channel.callSign}</h2>
          <ol>
            {upNext.map((t) => (
              <li key={t.id}>
                <span className={styles.upNextTitle}>{t.title}</span>
                <span className="tabular">{formatRuntime(t.runtimeSec)}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function CustomDetails({ custom }) {
  return (
    <div className={styles.details}>
      <p className={`label ${styles.onChannel}`}>Custom source · {custom.protocol.toUpperCase()}</p>
      <h1 className={`display ${styles.title}`}>{custom.host}</h1>
      <p className={`tabular ${styles.sourceUrl}`}>{custom.url}</p>
    </div>
  );
}
