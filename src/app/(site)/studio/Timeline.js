"use client";

import { useEffect, useRef } from "react";
import { formatRuntime } from "@/lib/manifest.js";
import { TINT_HEX } from "@/lib/studio/project.js";
import styles from "./studio.module.css";

const SNAP_PX = 9;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const stamp = (s) => `${formatRuntime(Math.floor(s))}.${Math.floor((s % 1) * 10)}`;

/**
 * The source video as a strip: filmstrip and waveform, scene cuts, suggested slots, and the creator's
 * breaks, messages and captions on it. Drag to move (it snaps to scene cuts and pauses), arrow keys to nudge.
 */
export function Timeline({ durationSec, playSec, thumbs, analysis, slots, project, selected, onSeek, onSelect, onMove, onUseSlot }) {
  const track = useRef(null);
  const drag = useRef(null);
  const pct = (s) => `${(clamp(s, 0, durationSec) / durationSec) * 100}%`;
  const secAt = (x) => {
    const r = track.current.getBoundingClientRect();
    return clamp(((x - r.left) / r.width) * durationSec, 0, durationSec);
  };
  const snap = (s) => {
    const reach = (SNAP_PX / track.current.getBoundingClientRect().width) * durationSec;
    const marks = [...(analysis?.cuts ?? []), ...(analysis?.silences ?? []).map((x) => (x.from + x.to) / 2)];
    const near = marks.reduce((best, m) => (Math.abs(m - s) < Math.abs(best - s) ? m : best), Infinity);
    return Math.abs(near - s) <= reach ? near : s;
  };

  const begin = (e, kind, item, edge) => {
    e.stopPropagation();
    onSelect({ kind, id: item.id });
    drag.current = { kind, item, edge, grab: secAt(e.clientX) - (edge ? item.at + item.durationSec : item.at) };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const s = snap(secAt(e.clientX) - d.grab);
    if (d.edge) onMove(d.kind, d.item.id, { durationSec: Math.max(1, Math.round((s - d.item.at) * 10) / 10) });
    else onMove(d.kind, d.item.id, { at: Math.round(clamp(s, 0, durationSec) * 100) / 100 });
  };
  const end = () => (drag.current = null);
  const nudge = (e, kind, item) => {
    const step = { ArrowLeft: -0.5, ArrowRight: 0.5 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.shiftKey && kind === "overlay") onMove(kind, item.id, { durationSec: Math.max(1, item.durationSec + step) });
    else onMove(kind, item.id, { at: clamp(Math.round((item.at + step) * 100) / 100, 0, durationSec) });
  };
  const scrub = (e) => {
    if (e.button !== 0) return;
    onSeek(secAt(e.clientX));
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlers = (kind, item) => ({
    onPointerDown: (e) => begin(e, kind, item),
    onPointerMove: move,
    onPointerUp: end,
    onPointerCancel: end,
    onKeyDown: (e) => nudge(e, kind, item),
    onClick: () => onSelect({ kind, id: item.id }),
  });

  return (
    <div className={styles.timeline}>
      <div className={styles.lanes} ref={track}>
        <div
          className={styles.strip}
          onPointerDown={scrub}
          onPointerMove={(e) => e.buttons === 1 && onSeek(secAt(e.clientX))}
          role="slider"
          tabIndex={0}
          aria-label="Playhead"
          aria-valuemin={0}
          aria-valuemax={Math.round(durationSec)}
          aria-valuenow={Math.round(playSec)}
          aria-valuetext={stamp(playSec)}
          onKeyDown={(e) => {
            const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            onSeek(clamp(playSec + step, 0, durationSec));
          }}
        >
          <div className={styles.film} aria-hidden="true">
            {thumbs.map((b, i) => (
              <Thumb key={i} bitmap={b} />
            ))}
          </div>
          <Wave peaks={analysis?.peaks} />
          {(analysis?.cuts ?? []).map((c) => (
            <i key={c} className={styles.cut} style={{ left: pct(c) }} aria-hidden="true" />
          ))}
        </div>

        <div className={styles.lane} aria-label="Ad breaks" role="group">
          <span className={styles.laneName}>Breaks</span>
          {slots.map((s) => (
            <button key={s.at} type="button" className={styles.slot} style={{ left: pct(s.at) }} onClick={() => onUseSlot(s)} title={`Suggested: ${s.why}`} data-nav>
              <span aria-hidden="true">+</span>
              <span className="visually-hidden">
                Add a break at {stamp(s.at)}, {s.why}
              </span>
            </button>
          ))}
          {project.breaks.map((b) => (
            <button
              key={b.id}
              type="button"
              className={styles.breakFlag}
              style={{ left: pct(b.at), "--tint": TINT_HEX[b.tint] ?? TINT_HEX.yellow }}
              aria-pressed={selected?.id === b.id}
              aria-label={`${b.kind === "clip" ? "Clip" : "Ad card"} break at ${stamp(b.at)}, ${b.durationSec} seconds. Arrow keys move it.`}
              data-nav
              {...handlers("break", b)}
            >
              {Math.round(b.durationSec)}s
            </button>
          ))}
        </div>

        <div className={styles.lane} aria-label="Messages" role="group">
          <span className={styles.laneName}>Messages</span>
          {project.overlays.map((o) => (
            <div key={o.id} className={styles.block} style={{ left: pct(o.at), width: `calc(${pct(Math.min(durationSec, o.at + o.durationSec))} - ${pct(o.at)})` }} data-selected={selected?.id === o.id || undefined}>
              <button
                type="button"
                className={styles.blockBody}
                aria-pressed={selected?.id === o.id}
                aria-label={`Message “${o.title}” at ${stamp(o.at)} for ${o.durationSec} seconds. Arrow keys move it; Shift and arrows change its length.`}
                data-nav
                {...handlers("overlay", o)}
              >
                {o.title}
              </button>
              <span className={styles.grip} aria-hidden="true" onPointerDown={(e) => begin(e, "overlay", o, true)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} />
            </div>
          ))}
        </div>

        {project.captions.cues.length > 0 && (
          <div className={`${styles.lane} ${styles.captionLane}`} data-off={!project.captions.on || undefined} aria-hidden="true">
            <span className={styles.laneName}>Captions</span>
            {project.captions.cues.map((c, i) => (
              <i key={i} className={styles.cueBar} style={{ left: pct(c.start), width: `calc(${pct(c.end)} - ${pct(c.start)})` }} />
            ))}
          </div>
        )}
        <i className={styles.playhead} style={{ left: pct(playSec) }} aria-hidden="true" />
      </div>
      <p className={`tabular ${styles.ruler}`} aria-hidden="true">
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <span key={f}>{formatRuntime(durationSec * f)}</span>
        ))}
      </p>
    </div>
  );
}

function Thumb({ bitmap }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!bitmap || !ref.current) return;
    const c = ref.current;
    c.width = bitmap.width;
    c.height = bitmap.height;
    c.getContext("2d").drawImage(bitmap, 0, 0);
  }, [bitmap]);
  return <canvas ref={ref} />;
}

function Wave({ peaks }) {
  if (!peaks) return null;
  let d = "";
  for (let i = 0; i < peaks.length; i++) d += `M${i + 0.5},${100 - Math.max(2, peaks[i] * 96)}V100`;
  return (
    <svg className={styles.wave} viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
