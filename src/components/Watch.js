"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BarsMark } from "@/components/BarsMark.js";
import { StarIcon } from "@/components/icons.js";
import { Player } from "@/components/Player.js";
import { channels } from "@/content/channels.js";
import { library, LICENCES, titleById } from "@/content/library.js";
import { stillFor } from "@/content/stills.js";
import { preferredStream, titleTint } from "@/lib/channels.js";
import { formatRuntime } from "@/lib/manifest.js";
import { setPrefs, toggleFavorite, usePrefs } from "@/lib/prefs.js";
import { CHANNEL_COOKIE } from "@/lib/prefsKey.js";
import styles from "./Watch.module.css";

const CUSTOM_ID = "custom";
const DIGIT_COMMIT_MS = 1300;

const SHORTCUTS = [
  [["↑", "↓"], "Change channel"],
  [["0–9"], "Go to channel number"],
  [["K"], "Play / pause"],
  [["M"], "Sound"],
  [["F"], "Full screen"],
  [["I"], "Stats for nerds"],
];

/** A `?src=` stream URL to preview (http/https only), e.g. a title packaged with media:package. */
function parseCustom(raw) {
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

/** Back on a remote (webOS 461, Tizen 10009), Escape or Backspace. */
const isBackKey = (e) => e.key === "Escape" || e.key === "Backspace" || e.key === "BrowserBack" || e.keyCode === 461 || e.keyCode === 10009;

const comingSoon = library.filter((t) => t.status !== "ready");

const channelLabel = (c) => `${c.number} ${c.name}`;
const isKnownChannel = (id) => channels.some((c) => c.id === id);

function focusPlayer() {
  document.querySelector('[data-nav="player"]')?.focus({ preventScroll: true });
}

/**
 * @param {{ initialChannelId: string | null, customSrc: string | null, resumed: boolean }} props
 * `initialChannelId` is resolved on the server from ?ch= or the last-channel cookie.
 */
export function Watch({ initialChannelId, customSrc, resumed }) {
  const prefs = usePrefs();
  const custom = parseCustom(customSrc);

  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [digits, setDigits] = useState("");
  const [miss, setMiss] = useState(null);
  const digitsRef = useRef("");
  const digitTimer = useRef(0);
  const missTimer = useRef(0);

  const activeId = selectedId ?? initialChannelId ?? (custom ? CUSTOM_ID : channels[0].id);
  const lineupIds = [...(custom ? [CUSTOM_ID] : []), ...channels.map((c) => c.id)];
  const channel = channels.find((c) => c.id === activeId) ?? null;
  const programme = channel ? programmeFor(channel) : null;
  const welcome = resumed && !selectedId ? channel : null;

  const neighbour = (step) => lineupIds[(lineupIds.indexOf(activeId) + step + lineupIds.length) % lineupIds.length];
  const labelFor = (id) => (id === CUSTOM_ID ? "Custom source" : channelLabel(channels.find((c) => c.id === id)));

  useEffect(() => {
    if (channel) document.documentElement.dataset.tint = channel.tint;
    else delete document.documentElement.dataset.tint;
  }, [channel]);

  useEffect(() => {
    // TVs have no pointer: start with the player focused so the D-pad works straight away.
    if (document.documentElement.dataset.device === "tv") focusPlayer();
  }, []);

  useEffect(
    () => () => {
      clearTimeout(digitTimer.current);
      clearTimeout(missTimer.current);
    },
    [],
  );

  function tune(id) {
    setSelectedId(id);
    if (id === CUSTOM_ID) return;
    setPrefs({ lastChannel: id });
    document.cookie = `${CHANNEL_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
    const next = new URLSearchParams(window.location.search);
    next.set("ch", id);
    window.history.replaceState(window.history.state, "", `?${next}`);
  }

  function zap(step, source) {
    tune(neighbour(step));
    if (source === "swipe") setPrefs({ seenSwipeHint: true });
  }

  function commitDigits() {
    clearTimeout(digitTimer.current);
    const number = Number(digitsRef.current);
    digitsRef.current = "";
    setDigits("");
    if (!number) return;
    const target = channels.find((c) => c.number === number);
    if (target) {
      tune(target.id);
      return;
    }
    setMiss(number);
    clearTimeout(missTimer.current);
    missTimer.current = setTimeout(() => setMiss(null), 1600);
  }

  function pressDigit(d) {
    const next = (digitsRef.current + d).slice(0, 3);
    digitsRef.current = next;
    setDigits(next);
    setMiss(null);
    clearTimeout(digitTimer.current);
    if (next.length === 3) commitDigits();
    else digitTimer.current = setTimeout(commitDigits, DIGIT_COMMIT_MS);
  }

  const onKey = useEffectEvent((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    if (/^[0-9]$/.test(e.key)) {
      pressDigit(e.key);
      return;
    }
    const onPlayer = e.target === document.body || e.target?.dataset?.nav === "player";
    if (!onPlayer) {
      if (isBackKey(e) && e.target?.closest?.("[data-lineup]")) {
        e.preventDefault();
        focusPlayer();
      }
      return;
    }
    if (e.key === "Enter" && digitsRef.current) {
      e.preventDefault();
      commitDigits();
      return;
    }
    const step = { ArrowUp: -1, ArrowDown: 1, PageUp: 1, PageDown: -1, ChannelUp: 1, ChannelDown: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    zap(step, "key");
  });

  useEffect(() => {
    const handler = (e) => onKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const src = channel ? programme.stream?.url : custom?.url;
  const protocol = channel ? programme.stream?.protocol : custom?.protocol;
  const label = channel ? channelLabel(channel) : custom?.host;
  const shown = filter === "fav" ? channels.filter((c) => prefs.favorites.includes(c.id)) : channels;

  return (
    <div className={`shell ${styles.layout}`}>
      <section className={styles.stage} aria-label="Now playing">
        <Player
          src={src}
          protocol={protocol}
          label={label}
          poster={channel ? stillFor(programme.title.id) : null}
          sound={{ on: prefs.soundOn, volume: prefs.volume }}
          onSoundChange={({ on, volume }) => setPrefs({ soundOn: on, volume })}
          onZap={zap}
          zapLabels={{ prev: labelFor(neighbour(-1)), next: labelFor(neighbour(1)) }}
          overlay={channel && <LowerThird key={`lt-${activeId}`} channel={channel} title={programme.title} />}
          hud={
            <>
              <ChannelOsd key={`osd-${activeId}`} channel={channel} custom={custom} digits={digits} miss={miss} />
              {!prefs.seenSwipeHint && lineupIds.length > 1 && <SwipeHint />}
            </>
          }
        />
      </section>

      <div className={styles.side}>
        <aside className={styles.lineup} aria-labelledby="lineup-heading" data-lineup>
          <div className={styles.lineupHead}>
            <h2 id="lineup-heading" className="label">
              Channels
            </h2>
            <div className={styles.tabs} role="group" aria-label="Show">
              {[
                ["all", `All ${channels.length}`],
                ["fav", `Favourites ${prefs.favorites.filter(isKnownChannel).length}`],
              ].map(([value, text]) => (
                <button key={value} type="button" className={styles.tab} aria-pressed={filter === value} onClick={() => setFilter(value)} data-nav>
                  {value === "fav" && <StarIcon filled={filter === "fav"} />}
                  {text}
                </button>
              ))}
            </div>
          </div>

          <ul className={styles.channelList}>
            {custom && filter === "all" && (
              <ChannelRow
                id={CUSTOM_ID}
                number="SRC"
                name="Custom source"
                now={custom.host}
                active={activeId === CUSTOM_ID}
                onTune={() => {
                  tune(CUSTOM_ID);
                  focusPlayer();
                }}
              />
            )}
            {shown.map((c) => {
              const now = titleById[c.playlist[0]];
              return (
                <ChannelRow
                  key={c.id}
                  id={c.id}
                  tint={c.tint}
                  number={c.number}
                  name={c.name}
                  callSign={c.callSign}
                  now={now.title}
                  still={stillFor(now.id)}
                  active={activeId === c.id}
                  favorite={prefs.favorites.includes(c.id)}
                  onTune={() => {
                    tune(c.id);
                    focusPlayer();
                  }}
                  onFavorite={() => toggleFavorite(c.id)}
                />
              );
            })}
          </ul>
          {shown.length === 0 && (
            <p className={styles.empty}>
              <StarIcon />
              Star a channel to keep it here.
            </p>
          )}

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
        {comingSoon.length > 0 && <ComingSoon titles={comingSoon} />}
      </div>

      <section className={styles.info} aria-label="Programme details">
        {channel ? <NowPlaying key={channel.id} channel={channel} programme={programme} /> : <CustomDetails custom={custom} />}
      </section>

      {welcome && (
        <p className={styles.toast} role="status" data-tint={welcome.tint}>
          <span className={styles.toastSwatch} aria-hidden="true" />
          Welcome back. You were watching <strong>{channelLabel(welcome)}</strong>
        </p>
      )}
    </div>
  );
}

function ChannelRow({ id, tint, number, name, callSign, now, still, active, favorite, onTune, onFavorite }) {
  return (
    <li className={styles.row} data-tint={tint} data-active={active || undefined}>
      <button
        type="button"
        className={styles.card}
        aria-current={active ? "true" : undefined}
        onClick={onTune}
        data-nav
        data-channel={id}
      >
        <span className={styles.thumb}>
          {still ? <Image src={still} alt="" fill sizes="128px" placeholder="blur" className={styles.thumbImg} /> : <BarsMark className={styles.thumbBars} stretch />}
          {active && (
            <span className={styles.eq} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </span>
        <span className={styles.cardText}>
          <span className={`tabular ${styles.cardNumber}`}>
            {number}
            {callSign && (
              <span className={styles.callSign} aria-hidden="true">
                {" "}
                · {callSign}
              </span>
            )}
          </span>
          <span className={styles.cardName}>{name}</span>
          <span className={styles.cardNow}>
            <span className="visually-hidden">now showing </span>
            {now}
          </span>
        </span>
      </button>
      {onFavorite && (
        <button
          type="button"
          className={styles.fav}
          aria-pressed={favorite}
          aria-label={favorite ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
          title={favorite ? "Remove from favourites" : "Add to favourites"}
          onClick={onFavorite}
          data-nav
        >
          <StarIcon filled={favorite} />
        </button>
      )}
    </li>
  );
}

function ComingSoon({ titles }) {
  return (
    <Link href="/library" className={styles.teaser} data-nav>
      <span className="label">Coming to MyFAST</span>
      <span className={styles.teaserArt} aria-hidden="true">
        {titles.slice(0, 4).map((t) => (
          <span key={t.id} data-tint={titleTint(t.id, channels)}>
            {t.title}
          </span>
        ))}
      </span>
      <span className={styles.teaserText}>
        {titles.length} more open films are being prepared for air.
        <span className={styles.teaserCta}>
          See the library <span aria-hidden="true">→</span>
        </span>
      </span>
    </Link>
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

function ChannelOsd({ channel, custom, digits, miss }) {
  if (digits || miss) {
    return (
      <div className={styles.osd} data-mode="entry" role="status" aria-live="assertive">
        <span className={`tabular ${styles.osdNumber}`}>{miss ? miss : digits.padEnd(3, "–")}</span>
        {miss && <span className={`label ${styles.osdName}`}>No channel</span>}
      </div>
    );
  }
  return (
    <div className={styles.osd} data-tint={channel?.tint} aria-hidden="true">
      <span className={`tabular ${styles.osdNumber}`}>{channel ? channel.number : "SRC"}</span>
      <span className={`label ${styles.osdName}`}>{channel ? channel.callSign : custom?.host}</span>
    </div>
  );
}

function SwipeHint() {
  return (
    <p className={styles.swipeHint} aria-hidden="true">
      <span className={styles.swipeArrow}>←</span> Swipe to change channel <span className={styles.swipeArrow}>→</span>
    </p>
  );
}

function NowPlaying({ channel, programme }) {
  const { title, upNext } = programme;
  const licence = LICENCES[title.licence];
  return (
    <div className={styles.details} data-tint={channel.tint}>
      <div className={styles.detailsMain}>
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
      </div>

      {upNext.length > 0 && (
        <div className={styles.upNext}>
          <h2 className="label">Up next on {channel.callSign}</h2>
          <ol>
            {upNext.map((t, i) => {
              const still = stillFor(t.id);
              return (
                <li key={`${t.id}-${i}`}>
                  <span className={styles.upNextThumb}>
                    {still ? <Image src={still} alt="" fill sizes="96px" placeholder="blur" /> : <BarsMark className={styles.thumbBars} stretch />}
                  </span>
                  <span className={styles.upNextText}>
                    <span className={styles.upNextTitle}>{t.title}</span>
                    <span className={`tabular ${styles.upNextMeta}`}>
                      {t.year} · {formatRuntime(t.runtimeSec)}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}

function CustomDetails({ custom }) {
  return (
    <div className={styles.details}>
      <div className={styles.detailsMain}>
        <p className={`label ${styles.onChannel}`}>Custom source · {custom.protocol.toUpperCase()}</p>
        <h1 className={`display ${styles.title}`}>{custom.host}</h1>
        <p className={`tabular ${styles.sourceUrl}`}>{custom.url}</p>
      </div>
    </div>
  );
}

export function WatchSkeleton() {
  return (
    <div className={`shell ${styles.layout}`} aria-busy="true">
      <section className={styles.stage}>
        <div className={styles.skeletonFrame} />
      </section>
      <aside className={styles.lineup}>
        <div className={styles.skeletonList} />
      </aside>
    </div>
  );
}
