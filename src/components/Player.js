"use client";

import { useEffect, useRef, useState } from "react";
import { BarsMark } from "@/components/BarsMark.js";
import { FullscreenIcon, MutedIcon, PauseIcon, PlayIcon, SoundIcon } from "@/components/icons.js";
import { formatRuntime } from "@/lib/manifest.js";
import { describePlaybackError, LOAD_INTERRUPTED } from "@/lib/playerErrors.js";
import styles from "./Player.module.css";

function formatBitrate(bps) {
  if (!Number.isFinite(bps) || bps <= 0) return null;
  return bps >= 1e6 ? `${(bps / 1e6).toFixed(1)} Mbps` : `${Math.round(bps / 1e3)} kbps`;
}

function isTyping(target) {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/**
 * Shaka-backed player with TV-style chrome. `tuningLabel` is shown on the colour-bar card while
 * a new source loads; `overlay` renders above the video (e.g. the lower third).
 */
export function Player({ src, protocol, tuningLabel, overlay }) {
  const frameRef = useRef(null);
  const videoRef = useRef(null);
  const playerRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(null);
  const [failure, setFailure] = useState(null);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(true);
  const [buffering, setBuffering] = useState(false);
  const [time, setTime] = useState({ position: 0, duration: 0 });
  const [rendition, setRendition] = useState(null);

  const error = failure && (failure.global || failure.src === src) ? failure.info : null;
  const tuning = !error && loaded !== src;

  useEffect(() => {
    let cancelled = false;
    let player = null;
    (async () => {
      const mod = await import("shaka-player");
      const shaka = mod.Player ? mod : mod.default;
      shaka.polyfill.installAll();
      if (!shaka.Player.isBrowserSupported()) {
        if (!cancelled) setFailure({ src: undefined, info: describePlaybackError({ code: "UNSUPPORTED" }), global: true });
        return;
      }
      player = new shaka.Player();
      await player.attach(videoRef.current);
      if (cancelled) return player.destroy();
      player.configure({ streaming: { bufferingGoal: 20, rebufferingGoal: 2 } });
      player.addEventListener("buffering", (e) => setBuffering(e.buffering));
      player.addEventListener("error", (e) => {
        const { code, category } = e.detail ?? {};
        setFailure({ src: player.getAssetUri(), info: describePlaybackError({ code, category }) });
      });
      playerRef.current = player;
      setReady(true);
    })();
    return () => {
      cancelled = true;
      playerRef.current = null;
      player?.destroy();
    };
  }, []);

  useEffect(() => {
    const player = playerRef.current;
    if (!ready || !player || !src) return;
    let stale = false;
    player
      .load(src)
      .then(() => {
        if (stale) return;
        setLoaded(src);
        videoRef.current?.play().catch(() => {});
      })
      .catch((err) => {
        if (stale || err?.code === LOAD_INTERRUPTED) return;
        setFailure({ src, info: describePlaybackError(err) });
      });
    return () => {
      stale = true;
    };
  }, [src, ready]);

  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      const stats = playerRef.current?.getStats();
      if (stats && stats.height > 0) setRendition({ height: stats.height, bitrate: stats.streamBandwidth });
    }, 1000);
    return () => clearInterval(id);
  }, [ready]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return;
      const video = videoRef.current;
      if (!video) return;
      const key = e.key.toLowerCase();
      if (key === "k" || (key === " " && e.target === document.body)) {
        e.preventDefault();
        if (video.paused) video.play().catch(() => {});
        else video.pause();
      } else if (key === "m") {
        video.muted = !video.muted;
      } else if (key === "f") {
        toggleFullscreen(frameRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  };
  const toggleMute = () => {
    const video = videoRef.current;
    if (video) video.muted = !video.muted;
  };
  const progress = time.duration > 0 ? Math.min(1, time.position / time.duration) : 0;
  const bitrate = formatBitrate(rendition?.bitrate);

  return (
    <div className={styles.player}>
      <div ref={frameRef} className={styles.frame} data-tuning={tuning || undefined}>
        <video
          ref={videoRef}
          className={styles.video}
          muted
          autoPlay
          playsInline
          onPlay={() => setPaused(false)}
          onPause={() => setPaused(true)}
          onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
          onTimeUpdate={(e) => setTime({ position: e.currentTarget.currentTime, duration: e.currentTarget.duration })}
          onDurationChange={(e) => {
            const duration = e.currentTarget.duration;
            setTime((t) => ({ ...t, duration }));
          }}
          onDoubleClick={() => toggleFullscreen(frameRef.current)}
        />

        {!tuning && !error && overlay}

        {tuning && (
          <div className={styles.tuning} role="status" aria-live="polite">
            <BarsMark className={styles.bars} stretch />
            <p className={styles.tuningText}>
              <span className="label">Tuning</span>
              {tuningLabel && <span className={styles.tuningLabel}>{tuningLabel}</span>}
            </p>
          </div>
        )}

        {!tuning && buffering && !error && <div className={styles.spinner} role="status" aria-label="Buffering" />}

        {error && (
          <div className={styles.error} role="alert">
            <span className="label">Signal lost</span>
            <p className={styles.errorMessage}>{error.message}</p>
            <p className={`tabular ${styles.errorCode}`}>
              {error.category} · {error.code}
            </p>
          </div>
        )}

        {!tuning && !error && muted && (
          <button type="button" className={styles.unmute} onClick={toggleMute}>
            <MutedIcon />
            <span>Sound off</span>
          </button>
        )}
      </div>

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.button}
          onClick={togglePlay}
          aria-label={paused ? "Play (K)" : "Pause (K)"}
          title={paused ? "Play (K)" : "Pause (K)"}
          disabled={tuning || !!error}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </button>
        <button
          type="button"
          className={styles.button}
          onClick={toggleMute}
          aria-label={muted ? "Unmute (M)" : "Mute (M)"}
          title={muted ? "Unmute (M)" : "Mute (M)"}
        >
          {muted ? <MutedIcon /> : <SoundIcon />}
        </button>

        <div className={styles.progressWrap}>
          <span className={`tabular ${styles.time}`}>{formatRuntime(time.position)}</span>
          <div
            className={styles.progress}
            role="progressbar"
            aria-label="Programme progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <span className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
          </div>
          <span className={`tabular ${styles.time} ${styles.timeMuted}`}>{formatRuntime(time.duration || null)}</span>
        </div>

        <p className={`tabular ${styles.stats}`} aria-label="Stream quality">
          {protocol && <span className={styles.protocol}>{protocol.toUpperCase()}</span>}
          {rendition && !tuning ? (
            <span>
              {rendition.height}p{bitrate && <span className={styles.dim}> · {bitrate}</span>}
            </span>
          ) : (
            <span className={styles.dim}>—</span>
          )}
        </p>

        <button type="button" className={styles.button} onClick={() => toggleFullscreen(frameRef.current)} aria-label="Full screen (F)" title="Full screen (F)">
          <FullscreenIcon />
        </button>
      </div>
    </div>
  );
}

function toggleFullscreen(el) {
  if (!el) return;
  if (document.fullscreenElement) document.exitFullscreen?.();
  else el.requestFullscreen?.().catch(() => {});
}
