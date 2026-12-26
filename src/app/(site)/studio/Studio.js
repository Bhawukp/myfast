"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PauseIcon, PlayIcon } from "@/components/icons.js";
import { formatRuntime } from "@/lib/manifest.js";
import { buildTimeline, DEFAULT_BRAND, locate, outputTimeOf, PRESETS, suggestSlots } from "@/lib/studio/project.js";
import { PreviewPlayer } from "@/lib/studio/preview.js";
import { loadCanvasFont } from "@/lib/studio/render.js";
import { BrandPanel, BreaksPanel, CaptionsPanel, ExportPanel, MessagesPanel } from "./Panels.js";
import { Timeline } from "./Timeline.js";
import styles from "./studio.module.css";

const BRAND_KEY = "myfast:brand:v1";
const SAMPLE = "/samples/tears-of-steel-clip.mp4";
let seq = 0;
const uid = (p) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

function readBrand() {
  try {
    return { ...DEFAULT_BRAND, ...JSON.parse(localStorage.getItem(BRAND_KEY) ?? "{}") };
  } catch {
    return DEFAULT_BRAND;
  }
}

/** The app's display face as a URL, so canvases (and the worker) can use it. */
function displayFontUrl() {
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-archivo").split(",")[0].replace(/["']/g, "").trim();
  for (const sheet of document.styleSheets) {
    let rules = [];
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of rules) {
      if (r instanceof CSSFontFaceRule && r.style.getPropertyValue("font-family").replace(/["']/g, "") === family && /U\+0-FF|U\+0000-00FF/i.test(r.style.getPropertyValue("unicode-range") || "U+0-FF")) {
        const m = /url\("?([^")]+)"?\)/.exec(r.style.getPropertyValue("src"));
        if (m) return new URL(m[1], sheet.href ?? location.href).href;
      }
    }
  }
  return null;
}

const newCard = (at, brand) => ({ id: uid("b"), at, kind: "card", durationSec: 5, sponsored: true, template: "bars", tint: brand.tint, headline: "Your sponsor", line: "One clear line about the offer.", cta: "Shop now" });
const MESSAGE_DEFAULTS = {
  lower: { title: "Your name", text: "What you do" },
  cta: { title: "Follow for part two", text: "" },
  qr: { title: "Scan for the link", text: "", url: "https://example.com" },
  product: { title: "Product name", text: "₹499" },
};
const TABS = [
  ["breaks", "Ad breaks"],
  ["messages", "Messages"],
  ["captions", "Captions"],
  ["brand", "Brand"],
  ["export", "Export"],
];

export function Studio() {
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [scan, setScan] = useState(0);
  const [thumbs, setThumbs] = useState([]);
  const [brand, setBrand] = useState(readBrand);
  const [project, setProject] = useState({ title: "", preset: "16:9", fit: "blur", breaks: [], overlays: [], captions: { on: true, cues: [], language: null } });
  const [dubs, setDubs] = useState([]);
  const [files, setFiles] = useState({});
  const [selected, setSelected] = useState(null);
  const [tab, setTab] = useState("breaks");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [exporting, setExporting] = useState(null);
  const [exported, setExported] = useState(null);

  const canvasRef = useRef(null);
  const playerRef = useRef(null);
  const workerRef = useRef(null);
  const waiting = useRef(new Map());
  const jobs = useRef(0);

  const full = useMemo(() => ({ ...project, brand }), [project, brand]);
  const durationSec = meta?.durationSec ?? 0;
  const timeline = useMemo(() => buildTimeline(project.breaks, durationSec), [project.breaks, durationSec]);
  const slots = useMemo(
    () => (analysis ? suggestSlots({ durationSec, cuts: analysis.cuts, silences: analysis.silences }).filter((s) => project.breaks.every((b) => Math.abs(b.at - s.at) > 1.5)) : []),
    [analysis, durationSec, project.breaks],
  );
  const at = locate(timeline, time);
  // During a break the source playhead waits where the break was inserted.
  const playSec = at?.sourceSec ?? (at?.piece.kind === "break" ? at.piece.item.at : durationSec);

  /** One request to the worker; streaming replies go to `onEvent`, the final one resolves. */
  function ask(type, message, { done, onEvent, transfer } = {}) {
    const job = ++jobs.current;
    return new Promise((resolve, reject) => {
      waiting.current.set(job, (msg) => {
        if (msg.type === "error") reject(new Error(msg.message));
        else if (msg.type === done || msg.type === "cancelled") resolve(msg);
        else return onEvent?.(msg);
        waiting.current.delete(job);
      });
      workerRef.current.postMessage({ type, job, ...message }, transfer ?? []);
    });
  }

  useEffect(() => {
    const worker = new Worker(new URL("../../../lib/studio/studio.worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => waiting.current.get(data.job)?.(data);
    worker.onerror = () => setError("The video engine stopped. Reload the page to start again.");
    workerRef.current = worker;
    loadCanvasFont(displayFontUrl());
    return () => worker.terminate();
  }, []);

  useEffect(() => {
    if (!meta) return;
    const player = new PreviewPlayer(canvasRef.current, { onTime: setTime, onPlaying: setPlaying });
    playerRef.current = player;
    const url = URL.createObjectURL(file);
    player.addMedia("source", url);
    return () => {
      player.destroy();
      URL.revokeObjectURL(url);
      playerRef.current = null;
    };
  }, [meta, file]);

  useEffect(() => {
    playerRef.current?.update({ project: full, timeline, focus: analysis?.focus, dubs });
  }, [full, timeline, analysis, dubs, meta]);

  useEffect(() => {
    try {
      localStorage.setItem(BRAND_KEY, JSON.stringify(brand));
    } catch {
      // Not remembered; still applied.
    }
    let alive = true;
    const player = playerRef.current;
    if (!player) return;
    if (!brand.logo) {
      player.images.delete("logo");
      player.dirty = true;
    } else {
      fetch(brand.logo)
        .then((r) => r.blob())
        .then(createImageBitmap)
        .then((b) => {
          if (!alive) return b.close();
          player.images.set("logo", b);
          player.dirty = true;
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [brand, meta]);

  // Leaving with unsaved work deserves a question.
  const dirty = !!meta && !exported && (project.breaks.length > 0 || project.overlays.length > 0 || project.captions.cues.length > 0);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function openVideo(f) {
    if (!f) return;
    setError("");
    setFile(f);
    setMeta(null);
    setAnalysis(null);
    setThumbs([]);
    setScan(0);
    setDubs([]);
    setFiles({});
    setExported(null);
    setTime(0);
    setSelected(null);
    setProject((p) => ({ ...p, title: f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), breaks: [], overlays: [], captions: { on: true, cues: [], language: null } }));
    try {
      const done = await ask("open", { file: f }, {
        done: "analysed",
        onEvent: (m) => {
          if (m.type === "opened") setMeta(m);
          if (m.type === "thumb") {
            setScan(m.done);
            setThumbs((t) => {
              const next = [...t];
              next[m.index] = m.bitmap;
              return next;
            });
          }
        },
      });
      setAnalysis(done);
    } catch (err) {
      setFile(null);
      setMeta(null);
      setError(err.message);
    }
  }

  async function openSample() {
    setError("");
    try {
      const res = await fetch(SAMPLE);
      if (!res.ok) throw new Error();
      openVideo(new File([await res.blob()], "Tears of Steel clip.mp4", { type: "video/mp4" }));
    } catch {
      setError("Couldn't load the sample. Check your connection and try again.");
    }
  }

  const patch = (p) => {
    setExported(null);
    setProject((prev) => ({ ...prev, ...(typeof p === "function" ? p(prev) : p) }));
  };
  const listOf = (kind) => (kind === "break" ? "breaks" : "overlays");
  const updateItem = (kind, id, change) => patch((p) => ({ [listOf(kind)]: p[listOf(kind)].map((x) => (x.id === id ? { ...x, ...change } : x)) }));
  const removeItem = (kind, id) => {
    patch((p) => ({ [listOf(kind)]: p[listOf(kind)].filter((x) => x.id !== id) }));
    setSelected(null);
  };
  const seekSource = (s) => playerRef.current?.seek(outputTimeOf(timeline, s) + 0.001);

  function select(sel) {
    setSelected(sel);
    if (!sel) return;
    setTab(sel.kind === "break" ? "breaks" : "messages");
    if (playerRef.current?.playing) playerRef.current.pause();
    // Jump into the thing being edited, past its entrance, so changes are visible at once.
    if (sel.kind === "break") {
      const piece = timeline.pieces.find((p) => p.item?.id === sel.id);
      if (piece) playerRef.current?.seek(piece.start + Math.min(1.2, piece.durationSec / 2));
    } else {
      const o = project.overlays.find((x) => x.id === sel.id);
      if (o) seekSource(o.at + Math.min(0.8, o.durationSec / 2));
    }
  }

  function addBreak(where, extra = {}) {
    const b = { ...newCard(Math.round(where * 100) / 100, brand), ...extra };
    patch((p) => ({ breaks: [...p.breaks, b] }));
    setSelected({ kind: "break", id: b.id });
    setTab("breaks");
    // The new timeline exists only after this render; land inside the card then.
    const start = outputTimeOf(timeline, where);
    setTimeout(() => playerRef.current?.seek(start + 1.2), 60);
  }

  function addOverlay(type) {
    const start = Math.min(playSec, Math.max(0, durationSec - 5));
    const o = { id: uid("o"), type, at: Math.round(start * 10) / 10, durationSec: Math.min(5, durationSec), sponsored: false, ...MESSAGE_DEFAULTS[type] };
    patch((p) => ({ overlays: [...p.overlays, o] }));
    setSelected({ kind: "overlay", id: o.id });
    setTimeout(() => seekSource(o.at + 0.8), 60);
  }

  /** Registers an image or clip for a break or message. Returns its id (and length, for clips). */
  async function addFile(f) {
    const id = uid("f");
    if (f.type.startsWith("image/")) {
      const bitmap = await createImageBitmap(f);
      playerRef.current?.images.set(id, bitmap);
      setFiles((all) => ({ ...all, [id]: { file: f, kind: "image", name: f.name } }));
      return { id, kind: "image" };
    }
    const url = URL.createObjectURL(f);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.src = url;
    const length = await new Promise((resolve, reject) => {
      v.onloadedmetadata = () => resolve(v.duration);
      v.onerror = () => reject(new Error("This browser can't play that clip. Try an H.264 MP4."));
    });
    playerRef.current?.addMedia(id, url);
    setFiles((all) => ({ ...all, [id]: { file: f, kind: "clip", name: f.name } }));
    return { id, kind: "clip", durationSec: Math.round(length * 100) / 100 };
  }

  async function runExport() {
    playerRef.current?.pause();
    setError("");
    setExported(null);
    setExporting({ done: 0, speed: 0 });
    const used = new Set([...project.breaks.flatMap((b) => [b.kind === "clip" ? b.fileId : b.imageId]), ...project.overlays.map((o) => o.imageId)]);
    const send = Object.fromEntries(Object.entries(files).filter(([id]) => used.has(id)));
    try {
      if (brand.logo) send.logo = { file: await (await fetch(brand.logo)).blob(), kind: "image" };
      const wake = await navigator.wakeLock?.request("screen").catch(() => null);
      const out = await ask("export", { project: full, timeline, files: send, dubs, focus: analysis?.focus, fontUrl: displayFontUrl() }, { done: "exported", onEvent: (m) => m.type === "progress" && setExporting(m) });
      wake?.release();
      if (out.type === "exported") {
        const name = `${(project.title || "myfast-video").replace(/[^\p{L}\p{N} ]/gu, "").trim().replace(/\s+/g, "-").toLowerCase() || "myfast-video"}-${project.preset.replace(":", "x")}.mp4`;
        setExported({ ...out, file: new File([out.file], name, { type: "video/mp4" }), url: URL.createObjectURL(out.file) });
      }
    } catch (err) {
      setError(`The export stopped: ${err.message}`);
    }
    setExporting(null);
  }

  if (!file || !meta) return <Intro busy={!!file} error={error} onFile={openVideo} onSample={openSample} />;

  const toggle = () => (playing ? playerRef.current.pause() : playerRef.current.play());
  const shared = { project, patch, brand, setBrand, selected, select, updateItem, removeItem, files, addFile, playSec, durationSec };
  return (
    <div className={styles.editor}>
      <header className={styles.bar}>
        <h1 className="visually-hidden">Creator Studio</h1>
        <input className={styles.title} value={project.title} onChange={(e) => patch({ title: e.target.value.slice(0, 90) })} aria-label="Video title" />
        <div className={styles.shape} role="radiogroup" aria-label="Shape">
          {Object.entries(PRESETS).map(([key, p]) => (
            <label key={key} title={p.hint}>
              <input type="radio" name="preset" checked={project.preset === key} onChange={() => patch({ preset: key })} data-nav />
              <span>
                <i style={{ aspectRatio: `${p.width} / ${p.height}` }} aria-hidden="true" />
                {p.label}
              </span>
            </label>
          ))}
        </div>
        <label className={styles.replace}>
          Change video
          <input type="file" accept="video/*" className="visually-hidden" onChange={(e) => openVideo(e.target.files[0])} />
        </label>
      </header>

      <section className={styles.stage} aria-label="Preview">
        <div className={styles.screen} data-preset={project.preset}>
          <canvas ref={canvasRef} onClick={toggle} role="img" aria-label="Preview of your video with everything you've added" />
        </div>
        <div className={styles.transport}>
          <button type="button" className={styles.play} onClick={toggle} aria-label={playing ? "Pause" : "Play"} data-nav>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <span className="tabular">
            {formatRuntime(time)} <span className={styles.dim}>/ {formatRuntime(timeline.durationSec)}</span>
          </span>
          <span className={styles.where}>{at?.piece.kind === "break" ? "Ad break" : at?.piece.kind === "end" ? "Closing card" : ""}</span>
        </div>
      </section>

      <section className={styles.inspector} aria-label="Edit">
        <div className={styles.tabs} role="tablist" aria-label="What to edit">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls="studio-panel" className={styles.tab} onClick={() => setTab(key)} data-nav>
              {label}
            </button>
          ))}
        </div>
        <div id="studio-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={styles.panel}>
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          {tab === "breaks" && <BreaksPanel {...shared} slots={slots} addBreak={addBreak} analysing={!analysis} />}
          {tab === "messages" && <MessagesPanel {...shared} addOverlay={addOverlay} />}
          {tab === "captions" && <CaptionsPanel {...shared} hasAudio={meta.hasAudio} dubs={dubs} setDubs={setDubs} getSpeech={async () => (await ask("speech", {}, { done: "speech" })).mono} seekSource={seekSource} />}
          {tab === "brand" && <BrandPanel {...shared} />}
          {tab === "export" && (
            <ExportPanel
              {...shared}
              timeline={timeline}
              exporting={exporting}
              exported={exported}
              ready={!!analysis}
              onExport={runExport}
              onCancel={() => workerRef.current.postMessage({ type: "cancel" })}
            />
          )}
        </div>
      </section>

      <section className={styles.dock} aria-label="Timeline">
        {!analysis && (
          <p className={styles.scan} role="status">
            Finding scene changes and pauses, {Math.round(scan * 100)}%
          </p>
        )}
        <Timeline
          durationSec={durationSec}
          playSec={playSec}
          thumbs={thumbs}
          analysis={analysis}
          slots={slots}
          project={project}
          selected={selected}
          onSeek={seekSource}
          onSelect={select}
          onMove={updateItem}
          onUseSlot={(s) => addBreak(s.at)}
        />
      </section>
    </div>
  );
}

function Intro({ busy, error, onFile, onSample }) {
  const [over, setOver] = useState(false);
  return (
    <div className={styles.intro}>
      <header className={styles.introHead}>
        <h1 className={`display ${styles.introTitle}`}>Put your sponsor, your link and your subtitles into your video</h1>
        <p className={styles.lede}>
          Add ad breaks at natural pauses, messages on screen, and subtitles or a dub in another language. Then save an MP4 for
          YouTube, Reels or WhatsApp. It all happens on this device; your video is never uploaded.
        </p>
      </header>
      <label
        className={styles.drop}
        data-over={over || undefined}
        data-busy={busy || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          onFile(e.dataTransfer.files[0]);
        }}
      >
        <input type="file" accept="video/*" className="visually-hidden" onChange={(e) => onFile(e.target.files[0])} disabled={busy} data-nav />
        <span className={styles.dropBars} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <strong>{busy ? "Opening your video…" : "Choose a video"}</strong>
        <span>{busy ? "" : "or drop one here. MP4, MOV, WebM or MKV."}</span>
      </label>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <p className={styles.sample}>
        No video to hand?{" "}
        <button type="button" onClick={onSample} disabled={busy} data-nav>
          Try a 40-second film clip
        </button>{" "}
        <span className={styles.dim}>Tears of Steel, (CC) Blender Foundation, mango.blender.org, CC BY 3.0</span>
      </p>
    </div>
  );
}
