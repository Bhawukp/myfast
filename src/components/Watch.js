"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { BarsMark } from "@/components/BarsMark.js";
import { StarIcon } from "@/components/icons.js";
import { LiveDubButton, LiveDubPanel, useLiveDub } from "@/components/LiveDub.js";
import { OnScreenRemote } from "@/components/OnScreenRemote.js";
import { Player } from "@/components/Player.js";
import { Reactions, WatchTogether } from "@/components/Together.js";
import { LICENCES, titleById } from "@/content/library.js";
import { stillFor } from "@/content/stills.js";
import { formatClock, formatIn, useNow } from "@/lib/clock.js";
import { builtinLineup, channelLabel, fromUserChannel } from "@/lib/lineup.js";
import { formatRuntime } from "@/lib/manifest.js";
import { livePaths } from "@/lib/media.js";
import { rememberChannelCookie, setPrefs, toggleFavorite, usePrefs } from "@/lib/prefs.js";
import { airingAt, nextAiring, offsetInto } from "@/lib/schedule.js";
import { useAdBreak } from "@/lib/useAdBreak.js";
import { airingForTune, useAiring } from "@/lib/useAiring.js";
import styles from "./Watch.module.css";

const CUSTOM_ID = "custom";
// Like a TV remote: about 2 s between digits (on-screen pads are tapped slower than keys are typed).
const DIGIT_COMMIT_MS = 2000;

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
    const path = url.pathname.toLowerCase();
    return { url: url.href, host: url.host, protocol: path.endsWith(".m3u8") ? "hls" : path.endsWith(".mp4") ? "mp4" : "dash" };
  } catch {
    return null;
  }
}

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/** Back on a remote (webOS 461, Tizen 10009), Escape or Backspace. */
const isBackKey = (e) => e.key === "Escape" || e.key === "Backspace" || e.key === "BrowserBack" || e.keyCode === 461 || e.keyCode === 10009;

function focusPlayer() {
  document.querySelector('[data-nav="player"]')?.focus({ preventScroll: true });
}

const stillForItem = (item) => (item?.titleId ? stillFor(item.titleId) : null);

/**
 * @param {{
 *   serverNowMs?: number | null, initialChannelId?: string | null, customSrc?: string | null,
 *   resumed?: boolean, guest?: import("@/lib/lineup.js").LineupChannel | null, guestBanner?: React.ReactNode
 * }} props
 * `initialChannelId` is resolved on the server from ?ch= or the last-channel cookie. `guest` is a shared
 * user channel opened from a link (/c#…). `liveFormat` picks HLS (default) or DASH for live channels.
 */
export function Watch({ serverNowMs = null, initialChannelId = null, customSrc = null, resumed = false, guest = null, guestBanner = null, liveFormat = "hls" }) {
  const prefs = usePrefs();
  const nowMs = useNow(1000, serverNowMs);
  // Clock times depend on the viewer's time zone, so they're only rendered once hydrated.
  const localNowMs = useNow(1000);
  const custom = parseCustom(customSrc);

  const saved = prefs.myChannels.map((s) => fromUserChannel(s.channel, s.payload));
  const yours = [...(guest && !saved.some((c) => c.id === guest.id) ? [guest] : []), ...saved];
  const lineup = [...builtinLineup, ...yours];

  const [selectedId, setSelectedId] = useState(null);
  const [filter, setFilter] = useState("all");
  const [digits, setDigits] = useState("");
  const [miss, setMiss] = useState(null);
  const digitsRef = useRef("");
  const digitTimer = useRef(0);
  const missTimer = useRef(0);

  const fallbackId = guest?.id ?? (custom ? CUSTOM_ID : builtinLineup[0].id);
  const wantedId = selectedId ?? initialChannelId ?? fallbackId;
  const activeId = wantedId === CUSTOM_ID ? (custom ? CUSTOM_ID : builtinLineup[0].id) : lineup.some((c) => c.id === wantedId) ? wantedId : builtinLineup[0].id;
  const channel = lineup.find((c) => c.id === activeId) ?? null;
  const live = !!channel?.live;
  const liveUrls = live ? livePaths(channel.id) : null;
  const liveKey = live ? `live:${channel.id}:${liveFormat}` : null;
  // Live channels: the programme is whatever the picture shows (the playhead's wall-clock time), so the
  // details and lower third change exactly when the stream crosses a programme boundary.
  const [playhead, setPlayhead] = useState(null);
  const playheadMs = playhead?.key === liveKey ? playhead.ms : null;
  const tuned = useAiring(live ? null : channel, nowMs);
  const liveAiring = live && (playheadMs ?? nowMs) != null ? airingAt(channel, playheadMs ?? nowMs) : null;
  const airing = live ? liveAiring : tuned.airing;
  const onAir = useAdBreak(live ? channel : null, airing, playheadMs);
  const dub = useLiveDub(live ? channel : null);
  const { startAt, advance } = tuned;
  const lineupIds = [...(custom ? [CUSTOM_ID] : []), ...lineup.map((c) => c.id)];
  const welcome = resumed && !selectedId ? channel : null;

  const neighbour = (step) => lineupIds[(lineupIds.indexOf(activeId) + step + lineupIds.length) % lineupIds.length];
  const channelById = (id) => lineup.find((c) => c.id === id);
  const labelFor = (id) => (id === CUSTOM_ID ? "Custom source" : channelLabel(channelById(id)));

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
    if (channelById(id)?.kind !== "builtin") return;
    rememberChannelCookie(id);
    if (window.location.pathname === "/") {
      const next = new URLSearchParams(window.location.search);
      next.set("ch", id);
      window.history.replaceState(window.history.state, "", `?${next}`);
    }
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
    const target = lineup.find((c) => c.number === number);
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
    // The on-screen pad is tapped slowly and has an OK button, so it waits longer.
    else digitTimer.current = setTimeout(commitDigits, document.querySelector("#remote:popover-open") ? DIGIT_COMMIT_MS * 2.5 : DIGIT_COMMIT_MS);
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

  // Warm up the channels either side, at the moment they're currently showing.
  const preload =
    nowMs == null
      ? []
      : [neighbour(1), neighbour(-1)]
          .map(channelById)
          .filter(Boolean)
          .map((c) => {
            if (c.live) return { key: `live:${c.id}:${liveFormat}`, url: livePaths(c.id)[liveFormat], protocol: liveFormat, startAt: null };
            const a = airingForTune(c, nowMs);
            return { key: a.key, url: a.item.url, protocol: a.item.protocol, startAt: offsetInto(a, nowMs) };
          });

  const item = airing?.item ?? null;
  const label = channel ? channelLabel(channel) : custom?.host;
  const show = (list) => (filter === "fav" ? list.filter((c) => prefs.favorites.includes(c.id)) : list);
  const shownBuiltin = show(builtinLineup);
  const shownYours = show(yours);
  const favCount = prefs.favorites.filter((id) => lineup.some((c) => c.id === id)).length;

  const renderRow = (c) => {
    const onNow = nowMs != null ? airingAt(c, nowMs) : null;
    return (
      <ChannelRow
        key={c.id}
        id={c.id}
        tint={c.tint}
        number={c.number}
        name={c.name}
        callSign={c.callSign}
        now={onNow?.item.title ?? c.tagline}
        progress={onNow ? (nowMs - onNow.startMs) / (onNow.endMs - onNow.startMs) : null}
        still={stillForItem(onNow?.item)}
        active={activeId === c.id}
        favorite={prefs.favorites.includes(c.id)}
        onTune={() => {
          tune(c.id);
          focusPlayer();
        }}
        onFavorite={() => toggleFavorite(c.id)}
      />
    );
  };

  return (
    <div className={`shell ${styles.layout}`}>
      <section className={styles.stage} aria-label="Now playing">
        <Player
          src={live ? liveUrls[liveFormat] : channel ? item?.url : custom?.url}
          protocol={live ? liveFormat : channel ? item?.protocol : custom?.protocol}
          loadKey={live ? liveKey : channel ? airing?.key : custom?.url}
          startAt={channel && !live ? startAt : null}
          liveStartMs={channel && !live ? (airing?.startMs ?? null) : null}
          live={live}
          liveUrls={liveUrls}
          adBreak={onAir.adBreak}
          breaks={onAir.breaks}
          captionAt={live ? dub.captionAt : undefined}
          controlsExtra={<LiveDubButton dub={dub} />}
          onVideoElement={dub.onVideoElement}
          programme={live && airing ? { startMs: airing.startMs, endMs: airing.endMs } : null}
          onPlayhead={live ? (ms) => setPlayhead((p) => (p?.key === liveKey && Math.abs(p.ms - ms) < 1000 ? p : { key: liveKey, ms })) : undefined}
          onEnded={channel && !live ? advance : undefined}
          preload={preload}
          label={label}
          poster={stillForItem(item)}
          sound={{ on: prefs.soundOn, volume: prefs.volume }}
          onSoundChange={({ on, volume }) => setPrefs({ soundOn: on, volume })}
          onZap={zap}
          zapLabels={{ prev: labelFor(neighbour(-1)), next: labelFor(neighbour(1)) }}
          overlay={
            channel &&
            item &&
            // Live: the lower third comes up whenever the programme itself is on screen (again after each break).
            (!live || onAir.kind === "programme") && <LowerThird key={`lt-${airing.key}-${onAir.pieceIndex}`} channel={channel} title={item.title} />
          }
          hud={
            <>
              <ChannelOsd key={`osd-${activeId}`} channel={channel} custom={custom} digits={digits} miss={miss} />
              {!prefs.seenSwipeHint && lineupIds.length > 1 && <SwipeHint />}
              <LiveDubPanel dub={dub} />
              {channel && <Reactions />}
            </>
          }
        />
        {guestBanner}
      </section>

      <div className={styles.side}>
        <aside className={styles.lineup} aria-labelledby="lineup-heading" data-lineup>
          <div className={styles.lineupHead}>
            <h2 id="lineup-heading" className="label">
              Channels
            </h2>
            <div className={styles.tabs} role="group" aria-label="Show">
              {[
                ["all", `All ${lineup.length}`],
                ["fav", `Favourites ${favCount}`],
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
            {shownBuiltin.map(renderRow)}
          </ul>
          {shownYours.length > 0 && (
            <>
              <h3 className={`label ${styles.groupLabel}`}>Your channels</h3>
              <ul className={styles.channelList}>{shownYours.map(renderRow)}</ul>
            </>
          )}
          {shownBuiltin.length + shownYours.length === 0 && (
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
          <div className={styles.remoteRow}>
            <OnScreenRemote />
          </div>
        </aside>
        <MakeYourOwn />
      </div>

      <section className={styles.info} aria-label="Programme details">
        {channel && airing ? (
          <NowPlaying key={airing.key} channel={channel} airing={airing} nowMs={localNowMs} />
        ) : custom ? (
          <CustomDetails custom={custom} />
        ) : null}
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

function ChannelRow({ id, tint, number, name, callSign, now, progress = null, still, active, favorite, onTune, onFavorite }) {
  return (
    <li className={styles.row} data-tint={tint} data-active={active || undefined}>
      <button type="button" className={styles.card} aria-current={active ? "true" : undefined} onClick={onTune} data-nav data-channel={id}>
        <span className={styles.thumb}>
          {still ? <Image src={still} alt="" fill sizes="128px" placeholder="blur" className={styles.thumbImg} /> : <BarsMark className={styles.thumbBars} stretch />}
          {active && (
            <span className={styles.eq} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
          {progress != null && (
            <span className={styles.thumbProgress} aria-hidden="true">
              <span style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress))})` }} />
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

function MakeYourOwn() {
  return (
    <Link href="/create" className={styles.teaser} data-nav>
      <span className="label">Your own channel</span>
      <span className={styles.teaserArt} aria-hidden="true">
        {["yellow", "cyan", "magenta", "green"].map((tint, i) => (
          <span key={tint} data-tint={tint}>
            {["Paste", "your", "videos", "→ live"][i]}
          </span>
        ))}
      </span>
      <span className={styles.teaserText}>
        Paste links to videos you host and get a 24/7 channel with a guide and a link to share. Free, no account.
        <span className={styles.teaserCta}>
          Make a channel <span aria-hidden="true">→</span>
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
        <span className={styles.ltTitle}>{title}</span>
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

function NowPlaying({ channel, airing, nowMs }) {
  const item = airing.item;
  const title = item.titleId ? titleById[item.titleId] : null;
  const licence = title ? LICENCES[title.licence] : null;
  const upNext = [];
  for (let a = nextAiring(channel, airing); upNext.length < 3; a = nextAiring(channel, a)) upNext.push(a);
  const remaining = nowMs != null ? airing.endMs - nowMs : null;

  return (
    <div className={styles.details} data-tint={channel.tint}>
      <div className={styles.detailsMain}>
        <p className={`label ${styles.onChannel}`}>
          <span className={styles.swatch} aria-hidden="true" />
          Now on {channel.number} · {channel.name}
          {nowMs != null && (
            <span className={`tabular ${styles.slot}`}>
              {formatClock(airing.startMs)}–{formatClock(airing.endMs)}
              {remaining > 0 && ` · ends ${formatIn(remaining)}`}
            </span>
          )}
        </p>
        <h1 className={`display ${styles.title}`}>{item.title}</h1>
        <WatchTogether url={channel.kind === "user" ? `/c#${channel.payload}` : `/?ch=${channel.id}`} label={`${channel.number} ${channel.name}`} />
        {title ? (
          <>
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
          </>
        ) : (
          <p className={styles.logline}>{channel.tagline}</p>
        )}
      </div>

      <div className={styles.upNext}>
        <div className={styles.upNextHead}>
          <h2 className="label">Up next on {channel.callSign}</h2>
          <Link href="/guide" className={styles.guideLink} data-nav>
            Full guide <span aria-hidden="true">→</span>
          </Link>
        </div>
        <ol>
          {upNext.map((a) => {
            const still = stillForItem(a.item);
            return (
              <li key={a.key}>
                <span className={styles.upNextThumb}>
                  {still ? <Image src={still} alt="" fill sizes="96px" placeholder="blur" /> : <BarsMark className={styles.thumbBars} stretch />}
                </span>
                <span className={styles.upNextText}>
                  <span className={styles.upNextTitle}>{a.item.title}</span>
                  <span className={`tabular ${styles.upNextMeta}`}>
                    {nowMs != null ? `${formatClock(a.startMs)} · ${formatIn(a.startMs - nowMs)}` : formatRuntime(a.item.runtimeSec ?? a.item.durationSec)}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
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
      <aside className={styles.side}>
        <div className={styles.skeletonList} />
      </aside>
    </div>
  );
}
