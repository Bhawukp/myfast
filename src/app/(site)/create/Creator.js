"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { titleById } from "@/content/library.js";
import { formatClock, now } from "@/lib/clock.js";
import { formatRuntime } from "@/lib/manifest.js";
import { removeUserChannel, saveUserChannel } from "@/lib/prefs.js";
import { probeSource } from "@/lib/probe.js";
import { airingsBetween } from "@/lib/schedule.js";
import { normaliseSource, splitPasted } from "@/lib/sources.js";
import { callSignFor, decodeUserChannel, encodeUserChannel, LIMITS, USER_TINTS, validateUserChannel } from "@/lib/userChannels.js";
import styles from "./create.module.css";

const DRAFT_KEY = "myfast:draft:v1";
const MAX_PARALLEL_PROBES = 3;

const SAMPLES = ["spring", "wing-it", "charge"].map((id) => ({ url: titleById[id].streams[0].url, title: titleById[id].title }));

let nextId = 1;
const uid = () => `i${Date.now().toString(36)}${(nextId++).toString(36)}`;

/** @typedef {{ id: string, url: string, protocol: string, title: string, status: "checking"|"ready"|"warn"|"error", durationSec: number|null, problems: {level: string, text: string}[], notes: string[] }} DraftItem */

function readDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    if (!d || !Array.isArray(d.items)) return null;
    return {
      name: typeof d.name === "string" ? d.name.slice(0, LIMITS.name) : "",
      tint: USER_TINTS.includes(d.tint) ? d.tint : "cyan",
      // Re-check every link on restore: hosts change.
      items: d.items
        .filter((i) => typeof i?.url === "string")
        .slice(0, LIMITS.items)
        .map((i) => itemFromInput(i.url, typeof i.title === "string" ? i.title : "")),
    };
  } catch {
    return null;
  }
}

function itemFromInput(input, title = "") {
  const n = normaliseSource(input);
  if (!n.ok) return { id: uid(), url: input, protocol: "mp4", title: title || input, status: "error", durationSec: null, problems: [{ level: "error", text: n.error }], notes: [] };
  return { id: uid(), url: n.url, protocol: n.protocol, title: title || n.title, status: "checking", durationSec: null, problems: [], notes: n.notes };
}

export function Creator() {
  const router = useRouter();
  const [draft] = useState(readDraft);
  const [name, setName] = useState(draft?.name ?? "");
  const [tint, setTint] = useState(draft?.tint ?? "cyan");
  const [items, setItems] = useState(/** @type {DraftItem[]} */ (draft?.items ?? []));
  const [paste, setPaste] = useState("");
  const [rights, setRights] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const inflight = useRef(new Map());
  const listRef = useRef(null);
  const drag = useRef(null);

  // Editing an existing channel: /create#<payload>
  useEffect(() => {
    const payload = location.hash.slice(1);
    if (!payload) return;
    decodeUserChannel(payload)
      .then((c) => {
        setName(c.name);
        setTint(c.tint);
        setItems(c.items.map((i) => itemFromInput(i.url, i.title)));
        setEditing(payload);
      })
      .catch((err) => setFormError(err.message));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ name, tint, items: items.map(({ url, title }) => ({ url, title })) }));
    } catch {
      // Storage full or disabled; the draft just won't survive a reload.
    }
  }, [name, tint, items]);

  // Probe links that are waiting, a few at a time.
  useEffect(() => {
    const map = inflight.current;
    const waiting = items.filter((i) => i.status === "checking" && !map.has(i.id));
    const free = MAX_PARALLEL_PROBES - map.size;
    for (const item of waiting.slice(0, Math.max(0, free))) {
      const controller = new AbortController();
      map.set(item.id, controller);
      probeSource(item, controller.signal)
        .then((r) => {
          const hasError = r.problems.some((p) => p.level === "error");
          setItems((list) =>
            list.map((i) =>
              i.id === item.id
                ? { ...i, durationSec: r.durationSec, problems: r.problems, status: hasError ? "error" : r.problems.length || i.notes.length ? "warn" : "ready" }
                : i,
            ),
          );
        })
        .catch(() => {})
        .finally(() => {
          if (map.get(item.id) === controller) map.delete(item.id);
          setItems((list) => [...list]);
        });
    }
  }, [items]);

  useEffect(() => {
    const map = inflight.current;
    return () => map.forEach((c) => c.abort());
  }, []);

  function addLinks(text) {
    const links = splitPasted(text);
    if (!links.length) return;
    setItems((list) => [...list, ...links.slice(0, LIMITS.items - list.length).map((l) => itemFromInput(l))]);
    setPaste("");
    setFormError(links.length + items.length > LIMITS.items ? `A channel can hold up to ${LIMITS.items} videos.` : "");
  }

  function remove(id) {
    inflight.current.get(id)?.abort();
    inflight.current.delete(id);
    setItems((list) => list.filter((i) => i.id !== id));
  }

  function move(index, delta) {
    setItems((list) => {
      const to = index + delta;
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      const [it] = next.splice(index, 1);
      next.splice(to, 0, it);
      return next;
    });
  }

  function retry(id) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, status: "checking", problems: [] } : i)));
  }

  // Pointer-based reordering (works with mouse, touch and pen).
  function onHandleDown(e, index) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { index, pointerId: e.pointerId };
    setItems((l) => l.map((i, n) => (n === index ? { ...i, dragging: true } : i)));
  }

  function onHandleMove(e) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const rows = [...(listRef.current?.children ?? [])];
    let target = d.index;
    rows.forEach((row, i) => {
      const r = row.getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2) target = i;
      if (i === 0 && e.clientY < r.top + r.height / 2) target = 0;
    });
    if (target !== d.index) {
      move(d.index, target - d.index);
      d.index = target;
    }
  }

  function onHandleUp() {
    drag.current = null;
    setItems((l) => l.map((i) => (i.dragging ? { ...i, dragging: false } : i)));
  }

  function onHandleKey(e, index) {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      move(index, e.key === "ArrowUp" ? -1 : 1);
      requestAnimationFrame(() => listRef.current?.children[index + (e.key === "ArrowUp" ? -1 : 1)]?.querySelector("[data-handle]")?.focus());
    }
  }

  const playable = items.filter((i) => i.status === "ready" || i.status === "warn");
  const checking = items.some((i) => i.status === "checking");
  const broken = items.filter((i) => i.status === "error").length;
  const totalSec = playable.reduce((s, i) => s + (i.durationSec ?? 0), 0);
  const blocker = !name.trim()
    ? "Give your channel a name."
    : !items.length
      ? "Add at least one video."
      : checking
        ? "Checking your links…"
        : broken
          ? `Remove or fix ${broken === 1 ? "the video" : `the ${broken} videos`} marked in red.`
          : !rights
            ? "Confirm you have the right to stream these videos."
            : "";

  async function goLive() {
    if (blocker || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const channel = validateUserChannel({
        name,
        tint,
        epochMs: now(),
        items: playable.map((i) => ({ url: i.url, title: i.title, durationSec: i.durationSec, protocol: i.protocol })),
      });
      const payload = await encodeUserChannel(channel);
      if (editing) removeUserChannel(editing);
      saveUserChannel(payload, channel);
      localStorage.removeItem(DRAFT_KEY);
      router.push(`/c?new=1#${payload}`);
    } catch (err) {
      setFormError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className={styles.layout}>
      <form
        className={styles.editor}
        onSubmit={(e) => {
          e.preventDefault();
          goLive();
        }}
        noValidate
      >
        <fieldset className={styles.step}>
          <legend className={styles.stepLabel}>
            <span className="tabular">01</span> Name and colour
          </legend>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Channel name</span>
            <input
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={LIMITS.name}
              placeholder="e.g. Friday Shorts"
              autoComplete="off"
              data-nav
            />
          </label>
          <div className={styles.field} role="radiogroup" aria-label="Channel colour">
            <span className={styles.fieldLabel}>Colour</span>
            <div className={styles.swatches}>
              {USER_TINTS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={tint === t}
                  aria-label={t}
                  className={styles.swatch}
                  data-tint={t}
                  onClick={() => setTint(t)}
                  data-nav
                />
              ))}
            </div>
          </div>
        </fieldset>

        <fieldset className={styles.step}>
          <legend className={styles.stepLabel}>
            <span className="tabular">02</span> Add videos
          </legend>
          <p className={styles.hint}>
            Direct links to MP4 files or HLS (.m3u8) / DASH (.mpd) streams, one per line. Dropbox, Google Drive and GitHub share links are converted for you.
          </p>
          <div className={styles.pasteRow}>
            <textarea
              className={`${styles.input} ${styles.paste}`}
              value={paste}
              onChange={(e) => setPaste(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  addLinks(paste);
                }
              }}
              placeholder="https://example.com/videos/episode-1.mp4"
              rows={3}
              aria-label="Video links"
              data-nav
            />
            <div className={styles.pasteActions}>
              <button type="button" className={styles.primarySmall} onClick={() => addLinks(paste)} disabled={!paste.trim()} data-nav>
                Add
              </button>
              {items.length === 0 && (
                <button type="button" className={styles.ghost} onClick={() => SAMPLES.forEach((s) => setItems((l) => [...l, itemFromInput(s.url, s.title)]))} data-nav>
                  Try sample videos
                </button>
              )}
            </div>
          </div>

          {items.length > 0 && (
            <ol className={styles.items} ref={listRef} aria-label="Running order">
              {items.map((item, index) => (
                <li key={item.id} className={styles.item} data-status={item.status} data-dragging={item.dragging || undefined}>
                  <button
                    type="button"
                    className={styles.handle}
                    aria-label={`Move ${item.title || "video"} (position ${index + 1} of ${items.length}). Use arrow keys.`}
                    onPointerDown={(e) => onHandleDown(e, index)}
                    onPointerMove={onHandleMove}
                    onPointerUp={onHandleUp}
                    onPointerCancel={onHandleUp}
                    onKeyDown={(e) => onHandleKey(e, index)}
                    data-handle
                  >
                    <span className="tabular">{String(index + 1).padStart(2, "0")}</span>
                    <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true">
                      {[3, 8, 13].flatMap((y) => [<circle key={`a${y}`} cx="2.5" cy={y} r="1.4" />, <circle key={`b${y}`} cx="7.5" cy={y} r="1.4" />])}
                    </svg>
                  </button>
                  <div className={styles.itemBody}>
                    <input
                      className={styles.itemTitle}
                      value={item.title}
                      onChange={(e) => setItems((l) => l.map((i) => (i.id === item.id ? { ...i, title: e.target.value.slice(0, LIMITS.title) } : i)))}
                      aria-label={`Title for video ${index + 1}`}
                      placeholder="Untitled video"
                    />
                    <p className={`tabular ${styles.itemMeta}`}>
                      <span className={styles.status}>
                        {item.status === "checking" ? "Checking…" : item.status === "error" ? "Can't play" : formatRuntime(item.durationSec)}
                      </span>
                      <span className={styles.itemHost}>
                        {item.protocol.toUpperCase()} · {safeHost(item.url)}
                      </span>
                    </p>
                    {[...item.notes.map((text) => ({ level: "note", text })), ...item.problems].map((p) => (
                      <p key={p.text} className={styles.problem} data-level={p.level}>
                        {p.text}
                      </p>
                    ))}
                  </div>
                  <div className={styles.itemActions}>
                    {item.status === "error" && item.url.startsWith("http") && (
                      <button type="button" className={styles.iconButton} onClick={() => retry(item.id)} aria-label="Check again" title="Check again">
                        ↻
                      </button>
                    )}
                    <button type="button" className={styles.iconButton} onClick={() => remove(item.id)} aria-label={`Remove ${item.title || "video"}`} title="Remove">
                      ✕
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </fieldset>

        <fieldset className={styles.step}>
          <legend className={styles.stepLabel}>
            <span className="tabular">03</span> Go live
          </legend>
          <label className={styles.rights}>
            <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} data-nav />
            <span>
              I own these videos or have permission to stream them publicly. MyFAST doesn&rsquo;t copy or host them; they play straight from my links.
            </span>
          </label>
          <div className={styles.submitRow}>
            <button type="submit" className={styles.primary} disabled={!!blocker || busy} data-nav>
              <span className={styles.tally} aria-hidden="true" />
              {busy ? "Going live…" : editing ? "Update channel" : "Go live"}
            </button>
            <p className={styles.blocker} role="status">
              {formError || blocker}
            </p>
          </div>
        </fieldset>
      </form>

      <Preview name={name} tint={tint} items={playable} totalSec={totalSec} />
    </div>
  );
}

function safeHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return "invalid link";
  }
}

function Preview({ name, tint, items, totalSec }) {
  const [startMs] = useState(() => now());
  const channel = { id: "preview", epochMs: startMs, items: items.map((i, n) => ({ key: `${n}`, durationSec: i.durationSec, title: i.title })) };
  const schedule = items.length ? airingsBetween(channel, startMs, startMs + 6 * 3600_000, 6) : [];
  const label = name.trim() || "Your channel";
  return (
    <aside className={styles.preview} data-tint={tint} aria-label="Preview">
      <p className="label">Preview</p>
      <div className={styles.card}>
        <span className={styles.cardBars} aria-hidden="true" />
        <span className={`tabular ${styles.cardNumber}`}>Your channel · {callSignFor(label)}</span>
        <span className={styles.cardName}>{label}</span>
        <span className={styles.cardMeta}>
          {items.length} video{items.length === 1 ? "" : "s"} · loops every {formatRuntime(totalSec)}
        </span>
      </div>
      <p className="label">First airings</p>
      {schedule.length ? (
        <ol className={styles.schedule}>
          {schedule.map((a, i) => (
            <li key={a.key}>
              <span className="tabular">{i === 0 ? "Now" : formatClock(a.startMs)}</span>
              <span className={styles.scheduleTitle}>{a.item.title}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>Videos you add appear here in running order.</p>
      )}
      <p className={styles.small}>
        Your channel starts the moment you go live and loops forever. Everyone with the link sees the same programme at the same time.
      </p>
    </aside>
  );
}
