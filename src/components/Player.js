"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { Ambient } from "@/components/Ambient.js";
import { BarsMark } from "@/components/BarsMark.js";
import {
  ChannelDownIcon,
  ChannelUpIcon,
  CloseIcon,
  ExitFullscreenIcon,
  FullscreenIcon,
  MutedIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  SoundIcon,
  StatsIcon,
} from "@/components/icons.js";
import { now } from "@/lib/clock.js";
import { formatRuntime } from "@/lib/manifest.js";
import { describePlaybackError, LOAD_INTERRUPTED } from "@/lib/playerErrors.js";
import { qoeBegin, qoeUpdate } from "@/lib/qoe.js";
import styles from "./Player.module.css";

const HIDE_AFTER_MS = 2800;
const SWIPE_MIN_PX = 56;
const CLICK_DELAY_MS = 220;
const LIVE_TOLERANCE_SEC = 12;
const MIME = { hls: "application/x-mpegurl", dash: "application/dash+xml", mp4: "video/mp4" };

/** Preloading costs a manifest and an init segment per neighbour; skip it when data or power is scarce. */
const canPreload = () =>
  typeof document !== "undefined" && document.documentElement.dataset.power !== "low" && !navigator.connection?.saveData;

export function formatBitrate(bps) {
  if (!Number.isFinite(bps) || bps <= 0) return null;
  return bps >= 1e6 ? `${(bps / 1e6).toFixed(1)} Mbps` : `${Math.round(bps / 1e3)} kbps`;
}

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

const noSubscribe = () => () => {};
const usePipSupported = () =>
  useSyncExternalStore(
    noSubscribe,
    () => !!document.pictureInPictureEnabled,
    () => false,
  );

async function startPlayback(video, sound) {
  if (!video) return;
  video.volume = sound.volume;
  if (sound.on) {
    video.muted = false;
    try {
      await video.play();
      return;
    } catch {
      // Autoplay with sound was blocked; fall back to muted. The saved preference is left alone.
    }
  }
  video.muted = true;
  video.play().catch(() => {});
}

function toggleFullscreen(frame, video) {
  if (document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  } else if (frame?.requestFullscreen) {
    frame
      .requestFullscreen({ navigationUI: "hide" })
      .then(() => screen.orientation?.lock?.("landscape").catch(() => {}))
      .catch(() => {});
  } else {
    video?.webkitEnterFullscreen?.();
  }
}

/**
 * Shaka-backed TV player.
 * - `hud` renders above everything (channel number OSD), `overlay` only while a picture is on screen.
 * - `onZap(step)` enables channel up/down buttons and swipe-to-zap.
 * - `loadKey` identifies one airing (the same file can air twice in a row); `startAt` is the media
 *   position to join at; `liveStartMs` is the wall-clock moment the airing began, used to show how far
 *   behind live the viewer is. `onEnded` fires when the programme finishes.
 * - `preload` lists the neighbouring channels' current airings ({ key, url, protocol }) to warm up.
 * - `live`: `src` is a stitched live stream. Shaka owns the live edge and the DVR window; the player
 *   reports the wall-clock time on screen through `onPlayhead(ms)` so the caller can work out which
 *   programme is showing, and `programme` ({ startMs, endMs }) drives the progress bar and Restart.
 *   `liveUrls` ({ hls, dash }) are shown in the stats panel so the stream can be opened in any player.
 * - `adBreak` ({ ad, index, count, remainingSec }) is the stitched spot on screen: the player shows
 *   "Ad 1 of 2 · 0:23" and the advertiser's link, and holds Restart / Go live until the break ends.
 *   `breaks` ([{ from, to }], fractions of the programme slot) are marked on the progress bar.
 * - `captionAt(ms)` returns the caption ({ text, lang }) for the picture's wall-clock time (LiveDub);
 *   `controlsExtra` goes in the control bar; `onVideoElement` receives the <video> (for dub ducking).
 */
export function Player({
  src,
  protocol,
  loadKey,
  startAt = null,
  liveStartMs = null,
  live = false,
  programme = null,
  onPlayhead,
  liveUrls = null,
  adBreak = null,
  breaks = [],
  adLinkTarget,
  captionAt,
  controlsExtra,
  onVideoElement,
  onEnded,
  preload = [],
  label,
  poster,
  hud,
  overlay,
  sound,
  onSoundChange,
  onZap,
  zapLabels,
}) {
  const loadId = loadKey ?? src;
  const frameRef = useRef(null);
  const videoRef = useRef(null);
  const playerRef = useRef(null);
  const soundRef = useRef(sound);
  const startAtRef = useRef(startAt);
  const loadIdRef = useRef(null);
  const preloadsRef = useRef(new Map());
  const zapStartRef = useRef(0);
  const hideTimer = useRef(0);
  const clickTimer = useRef(0);
  const pointerRef = useRef(null);
  const qoeRef = useRef(null);
  const labelRef = useRef(label);
  const stallRef = useRef(0);

  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(null);
  const [failure, setFailure] = useState(null);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [buffering, setBuffering] = useState(false);
  const [time, setTime] = useState({ position: 0, duration: 0 });
  const [liveEdge, setLiveEdge] = useState(null);
  const [stats, setStats] = useState(null);
  const [history, setHistory] = useState([]);
  const [statsOpen, setStatsOpen] = useState(false);
  const [zapMs, setZapMs] = useState(null);
  const [warmZap, setWarmZap] = useState(null);
  const [playingId, setPlayingId] = useState(null);
  const [idle, setIdle] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const pipSupported = usePipSupported();
  const onVideoElementRef = useRef(onVideoElement);
  useEffect(() => {
    onVideoElementRef.current?.(videoRef.current);
  }, []);

  const error = failure && (failure.global || failure.id === loadId) ? failure.info : null;
  const tuning = !error && loaded !== loadId;
  const chromeVisible = !idle || paused || tuning || !!error || hovering || statsOpen;

  useEffect(() => {
    soundRef.current = sound;
    startAtRef.current = startAt;
    labelRef.current = label;
  });

  useEffect(() => {
    let cancelled = false;
    let player = null;
    (async () => {
      const mod = await import("shaka-player");
      const shaka = mod.Player ? mod : mod.default;
      shaka.polyfill.installAll();
      if (!shaka.Player.isBrowserSupported()) {
        if (!cancelled) setFailure({ global: true, info: describePlaybackError({ code: "UNSUPPORTED" }) });
        return;
      }
      player = new shaka.Player();
      await player.attach(videoRef.current);
      if (cancelled) return player.destroy();
      // CMCD: startup, buffer and bitrate travel with each segment request, as a CDN would want them.
      player.configure({ streaming: { bufferingGoal: 20, rebufferingGoal: 2 }, cmcd: { enabled: true, useHeaders: false } });
      player.addEventListener("buffering", (e) => {
        setBuffering(e.buffering);
        // A stall after playback started is a rebuffer; the initial load is startup.
        const id = qoeRef.current;
        if (e.buffering && videoRef.current?.currentTime > 0 && !videoRef.current.paused) stallRef.current = performance.now();
        else if (!e.buffering && stallRef.current) {
          const ms = performance.now() - stallRef.current;
          stallRef.current = 0;
          qoeUpdate(id, (q) => {
            q.rebuffers++;
            q.rebufferMs += ms;
          });
        }
      });
      // The first adaptation is the initial pick, not a switch.
      player.addEventListener("adaptation", () =>
        qoeUpdate(qoeRef.current, (q) => {
          if (q.startupMs != null) q.switches++;
        }),
      );
      player.addEventListener("error", (e) => {
        const { code, category } = e.detail ?? {};
        setFailure({ id: loadIdRef.current, info: describePlaybackError({ code, category }) });
        qoeUpdate(qoeRef.current, (q) => q.errors.push(String(code ?? "error")));
      });
      playerRef.current = player;
      setReady(true);
    })();
    const preloads = preloadsRef.current;
    return () => {
      cancelled = true;
      playerRef.current = null;
      for (const entry of preloads.values()) entry.then((m) => m?.destroy()).catch(() => {});
      preloads.clear();
      player?.destroy();
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player || !src) return;
    let stale = false;
    zapStartRef.current = performance.now();
    loadIdRef.current = loadId;
    qoeRef.current = qoeBegin({ label: labelRef.current, protocol, url: src });
    const preloaded = preloadsRef.current.get(loadId);
    preloadsRef.current.delete(loadId);
    (async () => {
      // A preload carries the parsed manifest and init segment; load() still honours our fresh start time.
      const manager = preloaded ? await preloaded.catch(() => null) : null;
      if (stale) return manager?.destroy();
      setWarmZap(!!manager);
      await player.load(manager ?? src, startAtRef.current, MIME[protocol]);
      if (stale) return;
      setLoaded(loadId);
      startPlayback(videoRef.current, soundRef.current);
    })().catch((err) => {
      if (stale || err?.code === LOAD_INTERRUPTED) return;
      setFailure({ id: loadId, info: describePlaybackError(err) });
    });
    return () => {
      stale = true;
    };
  }, [src, loadId, protocol, ready]);

  // Warm up neighbouring channels once this one is playing, so zapping skips the manifest round trip.
  const preloadSignature = preload.map((p) => p.key).join("|");
  useEffect(() => {
    const player = playerRef.current;
    const map = preloadsRef.current;
    // Wait until this channel is actually playing so preloads never compete with first paint or startup.
    if (!ready || !player || playingId !== loadId || !canPreload()) return;
    const wanted = new Map(preload.filter((p) => p.protocol !== "mp4" && p.key !== loadId).map((p) => [p.key, p]));
    for (const [key, entry] of map) {
      if (!wanted.has(key)) {
        map.delete(key);
        entry.then((m) => m?.destroy()).catch(() => {});
      }
    }
    const timer = setTimeout(() => {
      for (const [key, p] of wanted) {
        if (map.has(key)) continue;
        map.set(key, player.preload(p.url, p.startAt ?? null, MIME[p.protocol]).catch(() => null));
      }
    }, 2500);
    return () => clearTimeout(timer);
    // preloadSignature captures the list's identity; the array itself is a new object every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, playingId, loadId, preloadSignature]);

  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      const player = playerRef.current;
      const video = videoRef.current;
      if (!player || !video || document.hidden) return;
      const s = player.getStats();
      const active = player.getVariantTracks().find((t) => t.active);
      let ahead = 0;
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= video.currentTime + 0.25 && video.buffered.end(i) >= video.currentTime) {
          ahead = video.buffered.end(i) - video.currentTime;
        }
      }
      setStats({
        width: s.width,
        height: s.height,
        bandwidth: s.streamBandwidth,
        estimate: s.estimatedBandwidth,
        dropped: s.droppedFrames,
        decoded: s.decodedFrames,
        buffer: ahead,
        codecs: active ? [active.videoCodec, active.audioCodec].filter(Boolean).join(" · ") : null,
      });
      setHistory((h) => [...h.slice(-39), ahead]);
      if (!video.paused) {
        qoeUpdate(qoeRef.current, (q) => {
          q.watchedSec += 1;
          if (s.streamBandwidth > 0) {
            q.bitrateSum += s.streamBandwidth;
            q.bitrateSamples++;
          }
          q.dropped = s.droppedFrames || 0;
          q.decoded = s.decodedFrames || 0;
        });
      }
      if (player.isLive()) {
        const range = player.seekRange();
        setLiveEdge({ behind: Math.max(0, range.end - video.currentTime), start: range.start, end: range.end });
      } else setLiveEdge(null);
    }, 1000);
    return () => clearInterval(id);
  }, [ready]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      clearTimeout(hideTimer.current);
      clearTimeout(clickTimer.current);
    };
  }, []);

  const poke = useCallback(() => {
    setIdle(false);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setIdle(true), HIDE_AFTER_MS);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };

  const setSound = (on) => {
    const video = videoRef.current;
    if (!video) return;
    if (on && video.volume === 0) video.volume = 0.6;
    video.muted = !on;
    onSoundChange?.({ on, volume: video.volume });
  };

  const changeVolume = (value) => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = value;
    video.muted = value === 0;
    onSoundChange?.({ on: value > 0, volume: value });
  };

  const togglePip = async () => {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await videoRef.current?.requestPictureInPicture();
    } catch {
      // Not allowed right now (e.g. before metadata); nothing to do.
    }
  };

  const onKey = useEffectEvent((e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
    poke();
    const onSurface = e.target === document.body || e.target === frameRef.current;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === "k" || key === "MediaPlayPause" || (key === " " && onSurface)) {
      e.preventDefault();
      togglePlay();
    } else if (key === "MediaPlay") videoRef.current?.play().catch(() => {});
    else if (key === "MediaPause") videoRef.current?.pause();
    else if (key === "m") setSound(videoRef.current?.muted ?? true);
    else if (key === "f") toggleFullscreen(frameRef.current, videoRef.current);
    else if (key === "p" && pipSupported) togglePip();
    else if (key === "i") setStatsOpen((o) => !o);
  });

  useEffect(() => {
    const handler = (e) => onKey(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const onPointerDown = (e) => {
    if (e.target.closest("[data-controls]")) return;
    pointerRef.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, type: e.pointerType };
  };

  const onPointerUp = (e) => {
    const start = pointerRef.current;
    pointerRef.current = null;
    if (!start || e.target.closest("[data-controls]")) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (start.type !== "mouse") {
      const swiped = Math.abs(dx) > SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5 && e.timeStamp - start.t < 800;
      if (swiped && onZap) onZap(dx < 0 ? 1 : -1, "swipe");
      else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
        if (chromeVisible && !paused) {
          clearTimeout(hideTimer.current);
          setIdle(true);
        } else poke();
      }
      return;
    }
    if (e.button !== 0) return;
    clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      togglePlay();
      poke();
    }, CLICK_DELAY_MS);
  };

  const onDoubleClick = (e) => {
    if (e.target.closest("[data-controls]")) return;
    clearTimeout(clickTimer.current);
    toggleFullscreen(frameRef.current, videoRef.current);
  };

  const showPicture = !tuning && !error;
  const started = showPicture && playingId === loadId;
  // Live streams: position and length are the programme's, measured on the wall clock of the picture.
  const playheadMs = live && started ? time.playheadMs : null;
  const position = playheadMs != null && programme ? Math.max(0, (playheadMs - programme.startMs) / 1000) : live ? 0 : time.position;
  const length = live ? (programme ? (programme.endMs - programme.startMs) / 1000 : 0) : time.duration;
  const progress = length > 0 ? Math.min(1, position / length) : 0;
  const buffered = length > 0 && stats ? Math.min(1, (position + stats.buffer) / length) : 0;
  const quality = stats?.height > 0 && !tuning ? `${stats.height}p` : null;
  // Only once this airing has actually started playing: before that, currentTime is still 0 (src= MP4s seek after metadata).
  const behindSec = live
    ? started && liveEdge
      ? liveEdge.behind
      : null
    : liveStartMs != null && started
      ? Math.max(0, (now() - liveStartMs) / 1000 - time.position)
      : null;
  const isLive = behindSec != null && behindSec < LIVE_TOLERANCE_SEC;
  // Restart is offered while the programme's first frame is still inside the DVR window.
  const restartTarget =
    live && playheadMs != null && programme && liveEdge ? time.position - (playheadMs - programme.startMs) / 1000 : null;
  // No seeking while a spot is on screen: that's the deal with the advertiser.
  const canRestart = !adBreak && restartTarget != null && restartTarget >= liveEdge.start - 0.5 && position > 5;

  const goLive = () => {
    const video = videoRef.current;
    if (!video) return;
    if (live) playerRef.current?.goToLive();
    else {
      if (liveStartMs == null) return;
      const target = (now() - liveStartMs) / 1000;
      if (target >= (video.duration || Infinity) - 1) onEnded?.();
      else video.currentTime = target;
    }
    video.play().catch(() => {});
  };

  const restart = () => {
    const video = videoRef.current;
    if (!video || !canRestart) return;
    video.currentTime = Math.max(restartTarget, liveEdge.start) + 0.05;
    video.play().catch(() => {});
  };

  return (
    <div className={styles.root} data-tuning={tuning || undefined}>
      <Ambient videoRef={videoRef} className={styles.ambient} />

      <div
        ref={frameRef}
        className={styles.frame}
        data-nav="player"
        data-chrome={chromeVisible ? "on" : "off"}
        data-playhead={playheadMs != null ? Math.round(playheadMs) : undefined}
        tabIndex={0}
        role="region"
        aria-roledescription="video player"
        aria-label={label ? `Player: ${label}` : "Player"}
        aria-keyshortcuts="K M F P I ArrowUp ArrowDown"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerMove={(e) => e.pointerType === "mouse" && poke()}
        onDoubleClick={onDoubleClick}
      >
        <video
          ref={videoRef}
          className={styles.video}
          muted
          playsInline
          onPlay={() => {
            setPaused(false);
            poke();
          }}
          onPause={() => setPaused(true)}
          onEnded={() => onEnded?.()}
          onPlaying={() => {
            setPlayingId(loadIdRef.current);
            if (!zapStartRef.current) return;
            const startup = Math.round(performance.now() - zapStartRef.current);
            setZapMs(startup);
            qoeUpdate(qoeRef.current, (q) => {
              q.startupMs ??= startup;
            });
            zapStartRef.current = 0;
          }}
          onVolumeChange={(e) => {
            setMuted(e.currentTarget.muted);
            setVolume(e.currentTarget.volume);
          }}
          onTimeUpdate={(e) => {
            const { currentTime, duration } = e.currentTarget;
            const player = playerRef.current;
            const playheadMs = live && player?.isLive() ? (player.getPlayheadTimeAsDate()?.getTime() ?? null) : null;
            setTime({ position: currentTime, duration, playheadMs });
            if (playheadMs != null) onPlayhead?.(playheadMs);
          }}
          onDurationChange={(e) => {
            const duration = e.currentTarget.duration;
            setTime((t) => ({ ...t, duration }));
          }}
        />

        {showPicture && overlay}

        {showPicture && <Caption cue={captionAt?.(time.playheadMs)} />}

        {showPicture && adBreak && (
          <div className={styles.adBreak}>
            <p className={styles.adBadge}>
              <span className={styles.adChip}>Ad</span>
              <span className="visually-hidden" aria-live="polite">
                Ad break: spot {adBreak.index} of {adBreak.count}
                {adBreak.ad ? ` from ${adBreak.ad.advertiser}` : ""}
              </span>
              <span className="tabular" aria-hidden="true">
                {adBreak.index} of {adBreak.count} · {formatRuntime(Math.ceil(adBreak.remainingSec))}
              </span>
            </p>
            {adBreak.ad && (
              <Link
                href={adBreak.ad.clickThrough}
                className={styles.adCta}
                target={adLinkTarget}
                rel={adLinkTarget ? "noopener" : undefined}
                data-nav
              >
                <span className={styles.adAdvertiser}>{adBreak.ad.advertiser}</span>
                {adBreak.ad.cta} <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        )}

        {tuning && (
          <div className={styles.tuning} role="status" aria-live="polite">
            {poster ? (
              <Image
                src={poster}
                alt=""
                fill
                preload
                fetchPriority="high"
                sizes="(min-width: 1100px) 70vw, 100vw"
                placeholder="blur"
                className={styles.poster}
              />
            ) : (
              <BarsMark className={styles.bars} stretch />
            )}
            <p className={styles.tuningText}>
              <span className={styles.tuningRing} aria-hidden="true" />
              <span className="label">Tuning</span>
              {label && <span className={styles.tuningLabel}>{label}</span>}
            </p>
          </div>
        )}

        {error && (
          <div className={styles.error} role="alert">
            <BarsMark className={styles.errorBars} stretch />
            <div className={styles.errorBody}>
              <span className="label">Signal lost</span>
              <p className={styles.errorMessage}>{error.message}</p>
              <p className={`tabular ${styles.errorCode}`}>
                {error.category} · {error.code}
              </p>
            </div>
          </div>
        )}

        <div key={loadId} className={styles.noise} aria-hidden="true" />

        {showPicture && buffering && <div className={styles.spinner} role="status" aria-label="Buffering" />}

        {hud}

        <div
          className={styles.chrome}
          data-controls
          onPointerEnter={(e) => e.pointerType === "mouse" && setHovering(true)}
          onPointerLeave={() => setHovering(false)}
          onFocus={poke}
        >
          {showPicture && muted && (
            <button type="button" className={styles.unmute} onClick={() => setSound(true)}>
              <MutedIcon />
              <span>Tap for sound</span>
            </button>
          )}

          {showPicture && paused && (
            <button type="button" className={styles.bigPlay} onClick={togglePlay} aria-label="Play">
              <PlayIcon />
            </button>
          )}

          <div className={styles.bar}>
            <div className={styles.progress} aria-hidden="true">
              <span className={styles.progressBuffered} style={{ transform: `scaleX(${buffered})` }} />
              <span className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
              {breaks.map((b) => (
                <span key={b.from} className={styles.progressBreak} style={{ left: `${b.from * 100}%`, width: `${Math.max(0.6, (b.to - b.from) * 100)}%` }} />
              ))}
            </div>

            <div className={styles.row}>
              <IconButton label={paused ? "Play" : "Pause"} shortcut="K" onClick={togglePlay} disabled={!showPicture}>
                {paused ? <PlayIcon /> : <PauseIcon />}
              </IconButton>

              {onZap && (
                <span className={styles.zapGroup}>
                  <IconButton label={`Previous channel${zapLabels?.prev ? `: ${zapLabels.prev}` : ""}`} shortcut="↑" onClick={() => onZap(-1, "button")}>
                    <ChannelUpIcon />
                  </IconButton>
                  <span className={`label ${styles.ch}`} aria-hidden="true">
                    CH
                  </span>
                  <IconButton label={`Next channel${zapLabels?.next ? `: ${zapLabels.next}` : ""}`} shortcut="↓" onClick={() => onZap(1, "button")}>
                    <ChannelDownIcon />
                  </IconButton>
                </span>
              )}

              <span className={styles.volume}>
                <IconButton label={muted ? "Unmute" : "Mute"} shortcut="M" onClick={() => setSound(muted)}>
                  {muted ? <MutedIcon /> : <SoundIcon />}
                </IconButton>
                <input
                  type="range"
                  className={styles.slider}
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                  aria-label="Volume"
                  style={{ "--fill": `${(muted ? 0 : volume) * 100}%` }}
                />
              </span>

              <span className={`tabular ${styles.time}`}>
                {formatRuntime(position)}
                <span className={styles.timeTotal}> / {formatRuntime(Number.isFinite(length) && length > 0 ? length : null)}</span>
              </span>

              {canRestart && (
                <button type="button" className={styles.goLive} onClick={restart} data-nav title="Watch this programme from the start">
                  Restart
                </button>
              )}

              {behindSec != null &&
                (isLive ? (
                  <span className={styles.live} title="You're watching live">
                    <span className={styles.liveDot} aria-hidden="true" />
                    Live
                  </span>
                ) : adBreak ? null : (
                  <button type="button" className={styles.goLive} onClick={goLive} data-nav title="Jump to what's on now">
                    <span className="tabular">−{formatRuntime(behindSec)}</span>
                    Go live
                  </button>
                ))}

              <span className={styles.spacer} />

              {controlsExtra}

              {quality && (
                <span className={`tabular ${styles.quality}`} title={[protocol?.toUpperCase(), formatBitrate(stats?.bandwidth)].filter(Boolean).join(" · ")}>
                  {quality}
                </span>
              )}
              <span className={styles.wideOnly}>
                <IconButton label="Stats for nerds" shortcut="I" onClick={() => setStatsOpen((o) => !o)} pressed={statsOpen}>
                  <StatsIcon />
                </IconButton>
                {pipSupported && (
                  <IconButton label="Picture in picture" shortcut="P" onClick={togglePip} disabled={!showPicture}>
                    <PipIcon />
                  </IconButton>
                )}
              </span>
              <IconButton label={fullscreen ? "Exit full screen" : "Full screen"} shortcut="F" onClick={() => toggleFullscreen(frameRef.current, videoRef.current)}>
                {fullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
              </IconButton>
            </div>
          </div>
        </div>

        {statsOpen && (
          <StatsPanel
            stats={stats}
            history={history}
            protocol={protocol}
            zapMs={zapMs}
            warmZap={warmZap}
            label={label}
            liveUrls={liveUrls}
            onClose={() => setStatsOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

/** A caption line, drawn inside the frame so it works in full screen and on a TV. */
function Caption({ cue }) {
  if (!cue?.text) return <div className={styles.captions} aria-hidden="true" />;
  return (
    <div className={styles.captions} aria-hidden="true">
      <p lang={cue.lang} className={styles.caption}>
        {cue.text}
      </p>
    </div>
  );
}

function IconButton({ label, shortcut, onClick, disabled, pressed, children }) {
  return (
    <button
      type="button"
      className={styles.button}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
      data-nav
    >
      {children}
    </button>
  );
}

function CopyUrl({ name, url }) {
  const [copied, setCopied] = useState(false);
  const absolute = typeof window === "undefined" ? url : new URL(url, window.location.origin).href;
  return (
    <div className={styles.copyRow}>
      <dt>{name}</dt>
      <dd>
        <code className={`tabular ${styles.copyUrl}`}>{absolute}</code>
        <button
          type="button"
          className={styles.copyButton}
          data-nav
          onClick={() =>
            navigator.clipboard
              ?.writeText(absolute)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => {})
          }
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </dd>
    </div>
  );
}

function StatsPanel({ stats, history, protocol, zapMs, warmZap, label, liveUrls, onClose }) {
  const max = Math.max(20, ...history);
  const points = history.map((v, i) => `${(i / 39) * 100},${30 - (v / max) * 28}`).join(" ");
  const rows = [
    ["Channel", label ?? "—"],
    ["Protocol", protocol?.toUpperCase() ?? "—"],
    ["Resolution", stats?.width ? `${stats.width}×${stats.height}` : "—"],
    ["Codecs", stats?.codecs ?? "—"],
    ["Variant bitrate", formatBitrate(stats?.bandwidth) ?? "—"],
    ["Est. bandwidth", formatBitrate(stats?.estimate) ?? "—"],
    ["Buffer ahead", stats ? `${stats.buffer.toFixed(1)} s` : "—"],
    ["Dropped frames", stats ? `${stats.dropped} / ${stats.decoded}` : "—"],
    ["Zap time", zapMs != null ? `${zapMs} ms${warmZap ? " · preloaded" : ""}` : "—"],
  ];
  return (
    <aside className={styles.statsPanel} data-controls aria-label="Stats for nerds">
      <header className={styles.statsHead}>
        <span className="label">Stats for nerds</span>
        <button type="button" className={styles.statsClose} onClick={onClose} aria-label="Close stats" data-nav>
          <CloseIcon />
        </button>
      </header>
      <dl className={styles.statsList}>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="tabular">{v}</dd>
          </div>
        ))}
      </dl>
      <svg className={styles.spark} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
        <polyline points={points} />
      </svg>
      <p className={`label ${styles.sparkLabel}`}>Buffer, last 40 s</p>
      {liveUrls && (
        <>
          <p className={`label ${styles.sparkLabel}`}>Use in any player (VLC, Safari, TV apps)</p>
          <dl className={styles.statsList}>
            <CopyUrl name="HLS" url={liveUrls.hls} />
            <CopyUrl name="DASH" url={liveUrls.dash} />
          </dl>
        </>
      )}
      <Link href="/qoe" className={styles.qoeLink} data-nav>
        Quality history for every stream you&rsquo;ve watched →
      </Link>
    </aside>
  );
}
