"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { DUB_LANGUAGES, hasBuiltinTranslator, LANGUAGES, languageOf, requestLanguagePack } from "@/lib/livedub/core.js";
import { formatRuntime } from "@/lib/manifest.js";
import { isSponsored, postCaption, PRESETS, TINT_HEX, toVtt } from "@/lib/studio/project.js";
import { drawAdCard } from "@/lib/studio/render.js";
import { subtitle } from "./speech.js";
import styles from "./studio.module.css";

const TEMPLATES = [
  ["bars", "Bars"],
  ["poster", "Poster"],
  ["split", "Split"],
];
const MESSAGES = [
  ["lower", "Name tag", "Who's talking, or a title"],
  ["cta", "Call to action", "Follow, subscribe, use a code"],
  ["qr", "QR code", "Send TV and desktop viewers to a link"],
  ["product", "Product", "Picture, name and price"],
];
const clock = (s) => `${formatRuntime(Math.floor(s))}.${Math.floor((s % 1) * 10)}`;

function Field({ label, children, hint }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function Text({ label, value, onChange, max = 80, hint, ...rest }) {
  return (
    <Field label={label} hint={hint}>
      <input type="text" value={value ?? ""} maxLength={max} onChange={(e) => onChange(e.target.value)} {...rest} />
    </Field>
  );
}

/** A number the creator can clear and retype; it applies when it's valid. */
function Seconds({ label, value, min = 0, max, onChange }) {
  const [draft, setDraft] = useState(null);
  return (
    <Field label={label}>
      <input
        type="number"
        inputMode="decimal"
        step="0.1"
        min={min}
        max={max}
        value={draft ?? Math.round(value * 10) / 10}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== "" && n >= min && n <= max) onChange(n);
        }}
        onBlur={() => setDraft(null)}
      />
    </Field>
  );
}

function Tints({ value, onChange }) {
  return (
    <fieldset className={styles.field}>
      <legend>Colour</legend>
      <div className={styles.tints}>
        {Object.entries(TINT_HEX).map(([name, hex]) => (
          <label key={name} style={{ "--c": hex }}>
            <input type="radio" name="tint" checked={value === name} onChange={() => onChange(name)} aria-label={name} data-nav />
            <i aria-hidden="true" />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function FileButton({ label, accept, onFile, name }) {
  const [problem, setProblem] = useState("");
  return (
    <div className={styles.fileRow}>
      <label className={styles.fileButton}>
        {label}
        <input
          type="file"
          accept={accept}
          className="visually-hidden"
          data-nav
          onChange={async (e) => {
            const f = e.target.files[0];
            e.target.value = "";
            if (!f) return;
            setProblem("");
            try {
              await onFile(f);
            } catch (err) {
              setProblem(err.message || "That file couldn't be opened.");
            }
          }}
        />
      </label>
      {name && <span className={styles.fileName}>{name}</span>}
      {problem && (
        <p className={styles.error} role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

const Sponsored = ({ checked, onChange }) => (
  <label className={styles.check}>
    <input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} data-nav />
    <span>Show a &ldquo;Sponsored&rdquo; label. Use it whenever you were paid or got something free.</span>
  </label>
);

export function BreaksPanel({ project, brand, selected, select, updateItem, removeItem, files, addFile, addBreak, slots, playSec, durationSec, analysing }) {
  const item = selected?.kind === "break" ? project.breaks.find((b) => b.id === selected.id) : null;
  if (!item) {
    return (
      <>
        <p className={styles.help}>A break pauses your video, shows a sponsor card or clip, then carries on from the same moment.</p>
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => addBreak(playSec)} data-nav>
            Add a break at {clock(playSec)}
          </button>
        </div>
        <h2 className={styles.sub}>Good places for a break</h2>
        {analysing ? (
          <p className={styles.help}>Looking for pauses and scene changes&hellip;</p>
        ) : slots.length ? (
          <ul className={styles.list}>
            {slots.map((s) => (
              <li key={s.at}>
                <button type="button" onClick={() => addBreak(s.at)} data-nav>
                  <span className="tabular">{clock(s.at)}</span>
                  <span>{s.why[0].toUpperCase() + s.why.slice(1)}</span>
                  <b>Add</b>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.help}>{project.breaks.length ? "Every suggested spot is taken." : "This video is too short for a suggestion. Add a break wherever you like."}</p>
        )}
        {project.breaks.length > 0 && (
          <>
            <h2 className={styles.sub}>Your breaks</h2>
            <ul className={styles.list}>
              {[...project.breaks]
                .sort((a, b) => a.at - b.at)
                .map((b) => (
                  <li key={b.id}>
                    <button type="button" onClick={() => select({ kind: "break", id: b.id })} data-nav>
                      <span className="tabular">{clock(b.at)}</span>
                      <span>{b.kind === "clip" ? (files[b.fileId]?.name ?? "Clip") : b.headline}</span>
                      <b>Edit</b>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </>
    );
  }
  const set = (change) => updateItem("break", item.id, change);
  return (
    <>
      <Back onClick={() => select(null)}>All breaks</Back>
      {item.kind === "card" ? (
        <>
          <fieldset className={styles.field}>
            <legend>Design</legend>
            <div className={styles.designs}>
              {TEMPLATES.map(([key, label]) => (
                <label key={key}>
                  <input type="radio" name="template" checked={item.template === key} onChange={() => set({ template: key })} data-nav />
                  <CardThumb card={{ ...item, template: key }} brand={brand} image={files[item.imageId]?.file} preset={project.preset} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Text label="Headline" value={item.headline} onChange={(headline) => set({ headline })} max={60} />
          <Text label="One line" value={item.line} onChange={(line) => set({ line })} max={120} />
          <Text label="Button" value={item.cta} onChange={(cta) => set({ cta })} max={32} />
          <FileButton label={item.imageId ? "Change picture" : "Add a picture"} accept="image/*" name={files[item.imageId]?.name} onFile={async (f) => set({ imageId: (await addFile(f)).id })} />
          <Tints value={item.tint} onChange={(tint) => set({ tint })} />
        </>
      ) : (
        <p className={styles.help}>
          Playing <strong>{files[item.fileId]?.name}</strong> with its own sound.
        </p>
      )}
      <FileButton
        label={item.kind === "clip" ? "Change clip" : "Use a video clip instead"}
        accept="video/*"
        onFile={async (f) => {
          const added = await addFile(f);
          if (added.kind !== "clip") throw new Error("Choose a video file.");
          set({ kind: "clip", fileId: added.id, durationSec: added.durationSec });
        }}
      />
      <div className={styles.pair}>
        <Seconds label="Starts at (s)" value={item.at} max={durationSec} onChange={(at) => set({ at })} />
        {item.kind === "card" && <Seconds label="Lasts (s)" value={item.durationSec} min={2} max={30} onChange={(d) => set({ durationSec: d })} />}
      </div>
      <Sponsored checked={item.sponsored} onChange={(sponsored) => set({ sponsored })} />
      <Remove onClick={() => removeItem("break", item.id)}>Delete break</Remove>
    </>
  );
}

const Back = ({ children, onClick }) => (
  <button type="button" className={styles.back} onClick={onClick} data-nav>
    <span aria-hidden="true">←</span> {children}
  </button>
);
const Remove = ({ children, onClick }) => (
  <button type="button" className={styles.remove} onClick={onClick} data-nav>
    {children}
  </button>
);

/** The card as it will look, drawn by the real renderer. */
function CardThumb({ card, brand, image, preset }) {
  const ref = useRef(null);
  const [bitmap, setBitmap] = useState(null);
  useEffect(() => {
    if (!image) return;
    let alive = true;
    createImageBitmap(image, { resizeWidth: 360 }).then((b) => (alive ? setBitmap(b) : b.close()));
    return () => {
      alive = false;
    };
  }, [image]);
  const { width, height } = PRESETS[preset];
  useEffect(() => {
    const c = ref.current;
    c.width = width / 4;
    c.height = height / 4;
    const images = new Map(image && bitmap ? [[card.imageId, bitmap]] : []);
    drawAdCard(c.getContext("2d"), c.width, c.height, card, 99, { brand, images });
  }, [card, brand, bitmap, image, width, height]);
  return <canvas ref={ref} style={{ aspectRatio: `${width} / ${height}` }} aria-hidden="true" />;
}

export function MessagesPanel({ project, selected, select, updateItem, removeItem, files, addFile, addOverlay, playSec, durationSec }) {
  const item = selected?.kind === "overlay" ? project.overlays.find((o) => o.id === selected.id) : null;
  if (!item) {
    return (
      <>
        <p className={styles.help}>Messages sit on top of your video while it plays. New ones start at {clock(playSec)}.</p>
        <ul className={styles.kinds}>
          {MESSAGES.map(([type, label, hint]) => (
            <li key={type}>
              <button type="button" onClick={() => addOverlay(type)} data-nav>
                <strong>{label}</strong>
                <span>{hint}</span>
              </button>
            </li>
          ))}
        </ul>
        {project.overlays.length > 0 && (
          <>
            <h2 className={styles.sub}>On your video</h2>
            <ul className={styles.list}>
              {[...project.overlays]
                .sort((a, b) => a.at - b.at)
                .map((o) => (
                  <li key={o.id}>
                    <button type="button" onClick={() => select({ kind: "overlay", id: o.id })} data-nav>
                      <span className="tabular">{clock(o.at)}</span>
                      <span>{o.title}</span>
                      <b>Edit</b>
                    </button>
                  </li>
                ))}
            </ul>
          </>
        )}
      </>
    );
  }
  const set = (change) => updateItem("overlay", item.id, change);
  return (
    <>
      <Back onClick={() => select(null)}>All messages</Back>
      <Text label={item.type === "lower" ? "Name or title" : item.type === "product" ? "Product" : "Text"} value={item.title} onChange={(title) => set({ title })} max={60} />
      {item.type === "lower" && <Text label="Second line" value={item.text} onChange={(text) => set({ text })} max={80} />}
      {item.type === "product" && (
        <>
          <Text label="Price or offer" value={item.text} onChange={(text) => set({ text })} max={24} />
          <FileButton label={item.imageId ? "Change picture" : "Add a picture"} accept="image/*" name={files[item.imageId]?.name} onFile={async (f) => set({ imageId: (await addFile(f)).id })} />
        </>
      )}
      {item.type === "qr" && <Text label="Link" type="url" value={item.url} onChange={(url) => set({ url })} max={300} hint="Short links scan best from across a room." />}
      <div className={styles.pair}>
        <Seconds label="Starts at (s)" value={item.at} max={durationSec} onChange={(at) => set({ at })} />
        <Seconds label="Lasts (s)" value={item.durationSec} min={1} max={Math.max(1, durationSec)} onChange={(d) => set({ durationSec: d })} />
      </div>
      <Sponsored checked={item.sponsored} onChange={(sponsored) => set({ sponsored })} />
      <Remove onClick={() => removeItem("overlay", item.id)}>Delete message</Remove>
    </>
  );
}

export function CaptionsPanel({ project, patch, hasAudio, dubs, setDubs, getSpeech, seekSource, playSec }) {
  const [target, setTarget] = useState(project.captions.language ?? "hi");
  const [dub, setDub] = useState(false);
  const [stage, setStage] = useState(null);
  const [problem, setProblem] = useState("");
  const abort = useRef(null);
  const { cues, on } = project.captions;
  const languages = LANGUAGES.filter((l) => hasBuiltinTranslator() || !l.builtinOnly);
  const canDub = DUB_LANGUAGES.includes(target);

  // Closing the panel must not leave a model running.
  useEffect(() => () => abort.current?.abort(), []);

  async function run() {
    requestLanguagePack(target);
    const controller = new AbortController();
    abort.current = controller;
    setProblem("");
    setStage({ label: "Reading the sound", ratio: 0 });
    try {
      const mono = await getSpeech();
      const out = await subtitle({ mono, target, dub: dub && canDub, onStage: setStage, signal: controller.signal });
      patch((p) => ({ captions: { ...p.captions, on: true, cues: out.cues, language: target } }));
      setDubs(out.dubs);
    } catch (err) {
      if (err.name !== "AbortError") setProblem(err.message);
    }
    setStage(null);
  }
  const setCue = (i, text) => patch((p) => ({ captions: { ...p.captions, cues: p.captions.cues.map((c, k) => (k === i ? { ...c, text } : c)) } }));

  if (!hasAudio) return <p className={styles.help}>This video has no sound, so there&rsquo;s nothing to subtitle.</p>;
  if (stage) {
    return (
      <div className={styles.working} role="status">
        <p>
          {stage.label}
          {stage.ratio > 0 && `, ${Math.round(stage.ratio * 100)}%`}
        </p>
        <span className={styles.meter}>
          <i style={{ transform: `scaleX(${stage.ratio})` }} />
        </span>
        <p className={styles.help}>This runs on your device, so older computers take longer. Keep this tab open.</p>
        <button type="button" className={styles.secondary} onClick={() => abort.current.abort()} data-nav>
          Cancel
        </button>
      </div>
    );
  }
  return (
    <>
      <p className={styles.help}>LiveDub listens to the English speech in your video and writes subtitles, translated if you like.</p>
      <Field label="Subtitles in">
        <select value={target} onChange={(e) => setTarget(e.target.value)} data-nav>
          {languages.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label} · {l.native}
            </option>
          ))}
        </select>
      </Field>
      <label className={styles.check} data-off={!canDub || undefined}>
        <input type="checkbox" checked={dub && canDub} disabled={!canDub} onChange={(e) => setDub(e.target.checked)} data-nav />
        <span>
          {canDub
            ? "Also record a spoken dub over the original sound. The voice model is a 260 MB download, once."
            : `A recorded dub isn't available in ${languageOf(target).label} yet. It works in English, Spanish, French and Portuguese.`}
        </span>
      </label>
      {problem && (
        <p className={styles.error} role="alert">
          {problem}
        </p>
      )}
      <button type="button" className={styles.primary} onClick={run} data-nav>
        {cues.length ? "Make them again" : "Make subtitles"}
      </button>
      {cues.length > 0 && (
        <>
          <div className={styles.cueHead}>
            <h2 className={styles.sub}>
              {cues.length} subtitles{dubs.length > 0 && ", with a dub"}
            </h2>
            <label className={styles.check}>
              <input type="checkbox" checked={on} onChange={(e) => patch((p) => ({ captions: { ...p.captions, on: e.target.checked } }))} data-nav />
              <span>Show on video</span>
            </label>
          </div>
          <p className={styles.help}>AI makes mistakes. Read them through and fix any line here.</p>
          <ol className={styles.cues}>
            {cues.map((c, i) => (
              <li key={`${c.start}-${i}`} data-now={(playSec >= c.start && playSec < c.end) || undefined}>
                <button type="button" className="tabular" onClick={() => seekSource(c.start + 0.05)} aria-label={`Go to ${clock(c.start)}`}>
                  {clock(c.start)}
                </button>
                <textarea rows={2} lang={project.captions.language ?? "en"} value={c.text} maxLength={200} onChange={(e) => setCue(i, e.target.value)} aria-label={`Subtitle at ${clock(c.start)}`} />
              </li>
            ))}
          </ol>
          <div className={styles.actions}>
            <button type="button" className={styles.secondary} onClick={() => save(new Blob([toVtt(cues)], { type: "text/vtt" }), `${project.title || "subtitles"}.vtt`)} data-nav>
              Save subtitle file
            </button>
            {dubs.length > 0 && (
              <button type="button" className={styles.secondary} onClick={() => setDubs([])} data-nav>
                Remove dub
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

function save(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export function BrandPanel({ brand, setBrand, project, patch }) {
  const set = (change) => setBrand((b) => ({ ...b, ...change }));
  async function setLogo(f) {
    // Kept small enough for localStorage; it's never drawn larger than this.
    const b = await createImageBitmap(f);
    const scale = Math.min(1, 300 / Math.max(b.width, b.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(b.width * scale), height: Math.round(b.height * scale) });
    c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
    set({ logo: c.toDataURL("image/png") });
  }
  return (
    <>
      <p className={styles.help}>Your brand kit is remembered on this device and used in every video you make here.</p>
      <Text label="Channel or brand name" value={brand.name} onChange={(name) => set({ name })} max={40} />
      <Text label="Handle" value={brand.handle} onChange={(handle) => set({ handle })} max={40} placeholder="@yourname" hint="Shown large on the closing card." />
      <Text label="Closing line" value={brand.cta} onChange={(cta) => set({ cta })} max={50} />
      <div className={styles.logoRow}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL, nothing to optimise */}
        {brand.logo && <img src={brand.logo} alt="Your logo" />}
        <FileButton label={brand.logo ? "Change logo" : "Add a logo"} accept="image/*" onFile={setLogo} />
        {brand.logo && <Remove onClick={() => set({ logo: null })}>Remove</Remove>}
      </div>
      <Tints value={brand.tint} onChange={(tint) => set({ tint })} />
      <Field label="Lettering">
        <select value={brand.font} onChange={(e) => set({ font: e.target.value })} data-nav>
          <option value="display">Broadcast</option>
          <option value="serif">Serif</option>
          <option value="mono">Typewriter</option>
        </select>
      </Field>
      <fieldset className={styles.field}>
        <legend>When the shape doesn&rsquo;t match</legend>
        <div className={styles.seg}>
          {[
            ["blur", "Blurred edges"],
            ["crop", "Crop to action"],
            ["fit", "Black bars"],
          ].map(([key, label]) => (
            <label key={key}>
              <input type="radio" name="fit" checked={project.fit === key} onChange={() => patch({ fit: key })} data-nav />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

export function ExportPanel({ project, brand, timeline, exporting, exported, ready, onExport, onCancel }) {
  const [rights, setRights] = useState(false);
  const [copied, setCopied] = useState(false);
  const sponsored = isSponsored(project);
  const { width, height } = PRESETS[project.preset];
  if (exporting) {
    const left = exporting.speed > 0 ? ((1 - exporting.done) * timeline.durationSec) / exporting.speed : null;
    return (
      <div className={styles.working} role="status">
        <p>
          Making your video, <span className="tabular">{Math.floor(exporting.done * 100)}%</span>
        </p>
        <span className={styles.meter}>
          <i style={{ transform: `scaleX(${exporting.done})` }} />
        </span>
        <p className={styles.help}>{left != null && exporting.done > 0.03 ? `About ${formatRuntime(Math.max(1, left))} left, at ${exporting.speed.toFixed(1)}× real time.` : "Getting going…"} Keep this tab open.</p>
        <button type="button" className={styles.secondary} onClick={onCancel} data-nav>
          Cancel
        </button>
      </div>
    );
  }
  const text = postCaption({ title: project.title || "My video", brand, sponsored, language: languageOf(project.captions.language)?.label });
  if (exported) {
    const share = { files: [exported.file], text };
    const canShare = typeof navigator.canShare === "function" && navigator.canShare(share);
    return (
      <>
        <h2 className={styles.doneTitle}>Your video is ready</h2>
        <video className={styles.result} data-preset={project.preset} src={exported.url} controls playsInline aria-label="Finished video" />
        <p className={`tabular ${styles.help}`}>
          {width}×{height} · {formatRuntime(exported.durationSec)} · {(exported.file.size / 1e6).toFixed(1)} MB · made in {formatRuntime(exported.seconds)}
        </p>
        <div className={styles.actions}>
          <a className={styles.primary} href={exported.url} download={exported.file.name} data-nav>
            Download MP4
          </a>
          {canShare && (
            <button type="button" className={styles.secondary} onClick={() => navigator.share(share).catch(() => {})} data-nav>
              Share
            </button>
          )}
        </div>
        <Field label="Caption for your post">
          <textarea rows={6} readOnly value={text} />
        </Field>
        <button
          type="button"
          className={styles.secondary}
          onClick={async () => {
            await navigator.clipboard.writeText(text).catch(() => {});
            setCopied(true);
          }}
          data-nav
        >
          {copied ? "Caption copied" : "Copy caption"}
        </button>
        {sponsored && <p className={styles.help}>This has a paid promotion. Also switch on the platform&rsquo;s own &ldquo;paid partnership&rdquo; label when you post; India&rsquo;s ASCI rules and most platforms require it.</p>}
        <p className={styles.help}>
          Want it on TV? Upload the file to your own site or storage, then paste its link into <Link href="/create">Make a channel</Link>.
        </p>
      </>
    );
  }
  return (
    <>
      <dl className={styles.facts}>
        <div>
          <dt>Length</dt>
          <dd className="tabular">{formatRuntime(timeline.durationSec)}</dd>
        </div>
        <div>
          <dt>Size</dt>
          <dd className="tabular">
            {width}×{height}
          </dd>
        </div>
        <div>
          <dt>Breaks</dt>
          <dd className="tabular">{project.breaks.length}</dd>
        </div>
        <div>
          <dt>Messages</dt>
          <dd className="tabular">{project.overlays.length}</dd>
        </div>
      </dl>
      <p className={styles.help}>You&rsquo;ll get an MP4 with a small &ldquo;Made with MyFAST&rdquo; mark and a two-second closing card.</p>
      <label className={styles.check}>
        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} data-nav />
        <span>I own this video and everything I&rsquo;ve added, or I have permission to use them.</span>
      </label>
      <button type="button" className={styles.primary} onClick={onExport} disabled={!rights || !ready} data-nav>
        Make my video
      </button>
      {!ready && <p className={styles.help}>Ready as soon as the timeline has been scanned.</p>}
    </>
  );
}
