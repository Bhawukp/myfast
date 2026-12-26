"use client";

import { useState, useSyncExternalStore } from "react";
import { formatBitrate } from "@/components/Player.js";
import { formatRuntime } from "@/lib/manifest.js";
import { clearQoe, getQoe, getServerQoe, subscribeQoe, summarise } from "@/lib/qoe.js";
import styles from "./qoe.module.css";

const STREAMDOCTOR = "https://streamdoctor-wheat.vercel.app";
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const sec = (ms) => (ms == null ? "–" : `${(ms / 1000).toFixed(2)} s`);
const pct = (x) => (x == null ? "–" : `${(x * 100).toFixed(x < 0.01 ? 2 : 1)} %`);

export function Qoe() {
  const list = useSyncExternalStore(subscribeQoe, getQoe, getServerQoe);
  const s = summarise(list);
  const recent = [...list].reverse();
  return (
    <div className={styles.page}>
      <header className={`shell ${styles.head}`}>
        <p className="label">Quality of experience</p>
        <h1 className={`display ${styles.title}`}>How your streams really played</h1>
        <p className={styles.lede}>
          Every time you tune in, the player records startup time, stalls, quality switches and dropped frames, and sends the
          same numbers to the CDN as CMCD on each segment request. This dashboard reads them from this device only.
        </p>
      </header>

      <div className="shell">
        {list.length === 0 ? (
          <p className={styles.empty}>No sessions yet. Watch a channel for a minute and come back.</p>
        ) : (
          <>
            <dl className={styles.tiles}>
              <Tile label="Median startup" value={sec(s.medianStartupMs)} note={`p90 ${sec(s.p90StartupMs)}`} />
              <Tile label="Rebuffer ratio" value={pct(s.rebufferRatio)} note="time stalled / time watched" />
              <Tile label="Quality switches" value={s.switchesPerHour == null ? "–" : `${Math.round(s.switchesPerHour)} /h`} note="ABR changes" />
              <Tile label="Watched" value={formatRuntime(s.watchedSec)} note={`${s.sessions} sessions`} />
              <Tile label="Errors" value={String(s.errors)} note="playback failures" />
            </dl>
            <StartupChart sessions={list.slice(-24)} />
            <SessionTable sessions={recent} />
            <button type="button" className={styles.clear} onClick={clearQoe} data-nav>
              Clear history
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function Tile({ label, value, note }) {
  return (
    <div className={styles.tile}>
      <dt>{label}</dt>
      <dd className={`tabular ${styles.value}`}>{value}</dd>
      <dd className={styles.note}>{note}</dd>
    </div>
  );
}

/** Startup time per session, oldest to newest. One series: the title names it, no legend. */
function StartupChart({ sessions }) {
  const [hover, setHover] = useState(null);
  const data = sessions.filter((x) => x.startupMs != null);
  if (data.length < 2) return null;
  const W = 720;
  const H = 180;
  const pad = { l: 44, r: 8, t: 12, b: 22 };
  const max = Math.max(1000, ...data.map((d) => d.startupMs));
  const top = Math.ceil(max / 1000) * 1000;
  const slot = (W - pad.l - pad.r) / data.length;
  const bw = Math.max(4, Math.min(28, slot - 2));
  const y = (ms) => pad.t + (H - pad.t - pad.b) * (1 - ms / top);
  const ticks = [0, top / 2, top];
  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartTitle}>Startup time per tune-in (last {data.length})</figcaption>
      <div className={styles.plot}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Startup times from ${sec(Math.min(...data.map((d) => d.startupMs)))} to ${sec(max)}; details in the table below`}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} className={styles.grid} />
              <text x={pad.l - 8} y={y(t) + 4} className={styles.axis} textAnchor="end">
                {(t / 1000).toFixed(t % 1000 ? 1 : 0)} s
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const x = pad.l + i * slot + (slot - bw) / 2;
            const h = Math.max(2, y(0) - y(d.startupMs));
            const r = Math.min(4, bw / 2, h);
            // Rounded data end, square at the baseline.
            const path = `M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + bw - r} Q${x + bw},${y(0) - h} ${x + bw},${y(0) - h + r} V${y(0)} Z`;
            return (
              <g key={d.id} onPointerEnter={() => setHover({ d, x: x + bw / 2 })} onPointerLeave={() => setHover(null)}>
                <rect x={pad.l + i * slot} y={pad.t} width={slot} height={H - pad.t - pad.b} fill="transparent" />
                <path d={path} className={styles.bar} data-active={hover?.d.id === d.id || undefined} />
              </g>
            );
          })}
        </svg>
        {hover && (
          <div className={styles.tooltip} style={{ left: `${(hover.x / W) * 100}%` }} role="status">
            <strong>{hover.d.label}</strong>
            <span className="tabular">
              {sec(hover.d.startupMs)} · {timeFmt.format(hover.d.startedAt)}
            </span>
          </div>
        )}
      </div>
    </figure>
  );
}

function SessionTable({ sessions }) {
  const [copied, setCopied] = useState(null);
  async function diagnose(s) {
    try {
      await navigator.clipboard.writeText(s.url);
      setCopied(s.id);
    } catch {
      setCopied(null);
    }
    window.open(STREAMDOCTOR, "_blank", "noopener");
  }
  return (
    <section aria-labelledby="sessions-title" className={styles.sessions}>
      <h2 id="sessions-title" className={`display ${styles.sectionTitle}`}>
        Sessions
      </h2>
      <div className={styles.tableWrap} role="region" aria-labelledby="sessions-title" tabIndex={0}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Channel</th>
              <th scope="col">Startup</th>
              <th scope="col">Stalls</th>
              <th scope="col">Switches</th>
              <th scope="col">Avg bitrate</th>
              <th scope="col">Dropped</th>
              <th scope="col">Watched</th>
              <th scope="col">
                <span className="visually-hidden">Diagnose</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id}>
                <td className="tabular">{timeFmt.format(s.startedAt)}</td>
                <th scope="row">
                  {s.label}
                  <span className={styles.proto}>{s.protocol}</span>
                </th>
                <td className="tabular">{sec(s.startupMs)}</td>
                <td className="tabular">{s.rebuffers ? `${s.rebuffers} · ${(s.rebufferMs / 1000).toFixed(1)} s` : "0"}</td>
                <td className="tabular">{s.switches}</td>
                <td className="tabular">{s.bitrateSamples ? formatBitrate(s.bitrateSum / s.bitrateSamples) : "–"}</td>
                <td className="tabular">{s.decoded ? pct(s.dropped / s.decoded) : "–"}</td>
                <td className="tabular">{formatRuntime(s.watchedSec)}</td>
                <td>
                  <button type="button" className={styles.diagnose} onClick={() => diagnose(s)} title="Copies this stream's URL and opens StreamDoctor" data-nav>
                    {copied === s.id ? "URL copied, paste it in StreamDoctor" : "Diagnose in StreamDoctor ↗"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.fine}>
        StreamDoctor is a free HLS/DASH check-up (manifests, ladders, CORS, DRM, playback under simulated networks) by the same
        author. The button copies the stream URL for you to paste there.
      </p>
    </section>
  );
}
