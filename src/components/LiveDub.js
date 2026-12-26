"use client";

import { useEffect, useRef, useState } from "react";
import { detectTier, hasBuiltinTranslator, LANGUAGES, LiveDubEngine } from "@/lib/livedub/engine.js";
import { livePaths } from "@/lib/media.js";
import styles from "./LiveDub.module.css";

/**
 * LiveDub state for one live channel. The engine is created on the first "Turn on" (a user gesture,
 * which Chrome's translator and speech need) and torn down when the channel changes or LiveDub is off.
 */
export function useLiveDub(channel) {
  const [, force] = useState(0);
  const [open, setOpen] = useState(false);
  const [tier, setTier] = useState(null);
  const [engine, setEngine] = useState(null);
  const videoRef = useRef(null);
  const engineRef = useRef(null);
  const enabled = !!channel?.live;

  useEffect(() => {
    let alive = true;
    // ?livedub (from the LiveDub ad) opens the panel once we know what this device can do.
    const wanted = new URLSearchParams(location.search).has("livedub");
    applyCaptionSize(readCaptionSize());
    detectTier().then((t) => {
      if (!alive) return;
      setTier(t);
      if (wanted) setOpen(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    engineRef.current = engine;
  }, [engine]);

  // A new channel means a new playlist: stop the old engine.
  const channelId = channel?.id;
  useEffect(
    () => () => {
      engineRef.current?.stop(videoRef.current);
      engineRef.current = null;
      setEngine(null);
    },
    [channelId],
  );

  const start = async ({ target, mode }) => {
    engineRef.current?.stop(videoRef.current);
    const e = new LiveDubEngine({
      channel,
      playlistUrl: new URL(livePaths(channel.id).hls.replace("master.m3u8", "audio.m3u8"), location.href).href,
      onChange: () => force((n) => n + 1),
    });
    engineRef.current = e;
    setEngine(e);
    await e.start({ target, mode, tier: tier.tier });
  };
  const stop = () => {
    engineRef.current?.stop(videoRef.current);
    engineRef.current = null;
    setEngine(null);
  };

  return {
    enabled,
    open,
    setOpen,
    tier,
    engine,
    active: !!engine && engine.state.status !== "error",
    start,
    stop,
    onVideoElement: (el) => {
      videoRef.current = el;
    },
    /** The caption to draw at the picture's wall-clock time; speaks it in dub mode. */
    captionAt: (ms) => {
      if (!engine || engine.state.status !== "running") return null;
      engine.setPlayhead(ms);
      const cue = engine.cueAt(ms);
      engine.speak(cue, videoRef.current);
      return cue;
    },
  };
}

export function LiveDubButton({ dub }) {
  if (!dub.enabled) return null;
  return (
    <button
      type="button"
      className={styles.toggle}
      data-on={dub.active || undefined}
      aria-expanded={dub.open}
      aria-controls="livedub-panel"
      onClick={() => dub.setOpen((o) => !o)}
      title="LiveDub: AI subtitles and dubbing on your device"
      data-nav
    >
      <span className={styles.cc} aria-hidden="true">
        CC
      </span>
      <span className={styles.toggleText}>LiveDub</span>
    </button>
  );
}

const SIZE_KEY = "myfast:caption-size";
function readCaptionSize() {
  try {
    return localStorage.getItem(SIZE_KEY) ?? "m";
  } catch {
    return "m";
  }
}
function applyCaptionSize(size) {
  document.documentElement.dataset.captionSize = size;
}

/** Caption size, remembered on this device (S / M / L). */
function CaptionSize() {
  const [size, setSize] = useState(readCaptionSize);
  const choose = (v) => {
    setSize(v);
    applyCaptionSize(v);
    try {
      localStorage.setItem(SIZE_KEY, v);
    } catch {
      // not remembered, still applied
    }
  };
  return (
    <fieldset className={styles.field}>
      <legend className="label">Caption size</legend>
      <div className={`${styles.segmented} ${styles.three}`} role="radiogroup" aria-label="Caption size">
        {[
          ["s", "Small"],
          ["m", "Medium"],
          ["l", "Large"],
        ].map(([value, label]) => (
          <label key={value} className={styles.option}>
            <input type="radio" name="caption-size" value={value} checked={size === value} onChange={() => choose(value)} data-nav />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const fmt = (x, digits = 1) => (x == null || !Number.isFinite(x) ? "–" : x.toFixed(digits));

export function LiveDubPanel({ dub }) {
  const [target, setTarget] = useState("hi");
  const [mode, setMode] = useState("subtitles");
  // On a phone the picture is too small to hold the panel, so it opens as a sheet over the page.
  const asSheet = (el) => {
    if (!el || el.matches(":popover-open") || !matchMedia("(max-width: 699px)").matches || document.fullscreenElement) return;
    el.popover = "manual";
    el.showPopover();
  };
  if (!dub.enabled || !dub.open) return null;
  const e = dub.engine;
  const st = e?.state;
  const builtin = hasBuiltinTranslator();
  const languages = LANGUAGES.filter((l) => builtin || !l.builtinOnly);
  const unsupported = dub.tier?.tier === "none";
  const s = e?.summary();

  return (
    <section id="livedub-panel" ref={asSheet} className={styles.panel} aria-labelledby="livedub-title" data-controls>
      <header className={styles.head}>
        <div>
          <p className={`label ${styles.kicker}`}>On-device AI</p>
          <h2 id="livedub-title" className={styles.title}>
            LiveDub
          </h2>
        </div>
        <button type="button" className={styles.close} onClick={() => dub.setOpen(false)} aria-label="Close LiveDub" data-nav>
          ×
        </button>
      </header>

      {unsupported ? (
        <p className={styles.note}>{dub.tier.reason} Captions need WebGPU, or a 4-core CPU with 4 GB of memory.</p>
      ) : !e || st.status === "error" ? (
        <>
          <p className={styles.lede}>
            Subtitles or a spoken dub in your language for films that never had them. Speech recognition and translation run in
            this browser; nothing is uploaded.
          </p>
          <fieldset className={styles.field}>
            <legend className="label">Language</legend>
            <select value={target} onChange={(ev) => setTarget(ev.target.value)} className={styles.select} aria-label="Language" data-nav>
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} · {l.native}
                </option>
              ))}
            </select>
          </fieldset>
          <fieldset className={styles.field}>
            <legend className="label">Mode</legend>
            <div className={styles.segmented} role="radiogroup" aria-label="Mode">
              {[
                ["subtitles", "Subtitles"],
                ["dub", "Dub (spoken)"],
              ].map(([value, label]) => (
                <label key={value} className={styles.option}>
                  <input type="radio" name="livedub-mode" value={value} checked={mode === value} onChange={() => setMode(value)} data-nav />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {st?.error && (
            <p className={styles.error} role="alert">
              {st.error}
            </p>
          )}
          <button type="button" className={styles.start} onClick={() => dub.start({ target, mode })} disabled={!dub.tier} data-nav>
            Turn on
          </button>
          <p className={styles.fine}>
            First use downloads a speech model once ({dub.tier?.tier === "webgpu" ? "about 80 MB, runs on your GPU" : "about 40 MB, runs on your CPU"}),
            then it&rsquo;s cached. Works on MyFAST&rsquo;s own channels; films with no dialogue stay quiet.
          </p>
        </>
      ) : (
        <>
          {st.status === "loading" && (
            <div className={styles.loading} role="status">
              <p>
                {st.progress < 0.999 ? (
                  <>
                    Downloading the speech model… <span className="tabular">{Math.round(st.progress * 100)}%</span>
                  </>
                ) : (
                  "Preparing the model on your device…"
                )}
              </p>
              <span className={styles.meter}>
                <span style={{ transform: `scaleX(${st.progress})` }} />
              </span>
            </div>
          )}
          {st.status === "running" && (
            <p className={styles.live} role="status">
              <span className={styles.liveDot} aria-hidden="true" />
              {LANGUAGES.find((l) => l.code === st.target)?.label} {st.mode === "dub" ? "dub" : "subtitles"} are on
            </p>
          )}
          <dl className={styles.hud} aria-label="LiveDub stats">
            <div>
              <dt>Model</dt>
              <dd>{st.model ?? "loading"}</dd>
            </div>
            <div>
              <dt>Runs on</dt>
              <dd>{st.device === "webgpu" ? "GPU · WebGPU" : "CPU · WebAssembly"}</dd>
            </div>
            <div>
              <dt>Translation</dt>
              <dd>{st.translator ?? "none (English)"}</dd>
            </div>
            <div>
              <dt>Per 8 s window</dt>
              <dd className="tabular">{s?.msPerWindow != null ? `${Math.round(s.msPerWindow)} ms` : "–"}</dd>
            </div>
            <div>
              <dt>Speed</dt>
              <dd className="tabular">{s?.rtf != null ? `${fmt(1 / s.rtf)}× real time` : "–"}</dd>
            </div>
            <div>
              <dt>Ready ahead</dt>
              <dd className="tabular">{s?.aheadSec != null ? `${fmt(s.aheadSec)} s` : "–"}</dd>
            </div>
            <div>
              <dt>Words / s</dt>
              <dd className="tabular">{fmt(s?.wordsPerSec)}</dd>
            </div>
            <div>
              <dt>Cues</dt>
              <dd className="tabular">{s?.cues ?? 0}</dd>
            </div>
          </dl>
          <CaptionSize />
          <button type="button" className={styles.stop} onClick={dub.stop} data-nav>
            Turn off
          </button>
        </>
      )}
    </section>
  );
}
