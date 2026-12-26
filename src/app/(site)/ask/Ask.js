"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { library } from "@/content/library.js";
import { stillFor } from "@/content/stills.js";
import { titleNotes } from "@/content/titleNotes.js";
import { buildChannel, rank } from "@/lib/ask.js";
import { hasPromptApi, understand } from "@/lib/askModel.js";
import { formatClock, formatIn } from "@/lib/clock.js";
import { builtinLineup, channelLabel } from "@/lib/lineup.js";
import { formatRuntime } from "@/lib/manifest.js";
import { airingsBetween } from "@/lib/schedule.js";
import { encodeUserChannel } from "@/lib/userChannels.js";
import styles from "./ask.module.css";

const EXAMPLES = [
  "Something short and funny with no dialogue",
  "Make me a sci-fi night channel",
  "A beautiful film the kids can watch",
  "Weird but not scary",
  "Robots and the future",
];
const ready = library.filter((t) => t.status === "ready");
const DIALOGUE = { none: "No dialogue", little: "Barely any dialogue", lots: "Dialogue-driven" };
const AUDIENCE = { all: "Fine for kids", "older-kids": "Older kids", teens: "Teens and up" };

/** When a title next starts on any channel (or is on now), within the next day. */
function nextAiring(titleId, nowMs) {
  let best = null;
  for (const channel of builtinLineup) {
    for (const a of airingsBetween(channel, nowMs, nowMs + 24 * 3600_000)) {
      if (a.item.titleId !== titleId) continue;
      const onNow = a.startMs <= nowMs;
      if (!best || (onNow && !best.onNow) || (!best.onNow && a.startMs < best.airing.startMs)) best = { channel, airing: a, onNow };
      break;
    }
  }
  return best;
}

function understoodChips(q) {
  const chips = [];
  if (q.maxSec) chips.push(`Under ${Math.round(q.maxSec / 60)} min`);
  if (q.minSec) chips.push(`Over ${Math.round(q.minSec / 60)} min`);
  if (q.dialogue) chips.push(DIALOGUE[q.dialogue]);
  if (q.audience === "all") chips.push("For kids");
  for (const m of q.moods) chips.push(m[0].toUpperCase() + m.slice(1));
  for (const m of q.avoidMoods) chips.push(`Not ${m}`);
  for (const t of q.topics.slice(0, 5)) chips.push(`“${t}”`);
  if (q.wantsChannel) chips.push("Make a channel");
  return chips;
}

export function Ask() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(null);
  const [aiReady, setAiReady] = useState(false);
  const inputRef = useRef(null);

  async function run(text) {
    const value = text.trim();
    if (!value) return;
    setBusy(true);
    const q = await understand(value);
    const ranked = rank(ready, titleNotes, q);
    const now = Date.now();
    setNowMs(now);
    setResult({ input: value, q, ...ranked });
    setBusy(false);
    const url = new URL(location.href);
    url.searchParams.set("q", value);
    history.replaceState(null, "", url);
  }

  useEffect(() => {
    let alive = true;
    const q = new URLSearchParams(location.search).get("q");
    Promise.resolve().then(() => {
      if (!alive) return;
      setAiReady(hasPromptApi());
      if (q) {
        setInput(q);
        run(q);
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className={styles.page}>
      <header className={`shell ${styles.head}`}>
        <p className="label">Ask MyFAST</p>
        <h1 className={`display ${styles.title}`}>What do you feel like watching?</h1>
        <form
          className={styles.form}
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            run(input);
          }}
        >
          <label htmlFor="ask-input" className="visually-hidden">
            Describe what you want to watch, or a channel to make
          </label>
          <input
            id="ask-input"
            ref={inputRef}
            className={styles.input}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Something short and funny with no dialogue…"
            autoComplete="off"
            enterKeyHint="search"
            data-nav
          />
          <button type="submit" className={styles.go} disabled={busy || !input.trim()} data-nav>
            {busy ? "Thinking…" : "Ask"}
          </button>
        </form>
        <ul className={styles.examples} aria-label="Try asking">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <button
                type="button"
                className={styles.example}
                onClick={() => {
                  setInput(ex);
                  run(ex);
                }}
                data-nav
              >
                {ex}
              </button>
            </li>
          ))}
        </ul>
        <p className={styles.engine}>
          {aiReady
            ? "Understood on your device with Chrome's built-in AI when its model is installed, otherwise MyFAST's own parser."
            : "Understood on your device by MyFAST's parser. Nothing you type is sent anywhere."}
        </p>
      </header>

      <div className="shell" aria-live="polite">
        {result && <Results result={result} nowMs={nowMs} />}
      </div>
    </div>
  );
}

function Results({ result, nowMs }) {
  const { q, matches, near, input } = result;
  const chips = understoodChips(q);
  const streamFor = (t) => {
    const s = t.streams[0];
    return { url: s.url, protocol: s.protocol };
  };
  const channel = buildChannel(input, q, matches, streamFor, nowMs);
  return (
    <section className={styles.results} aria-labelledby="results-title">
      <div className={styles.understood}>
        <h2 id="results-title" className="label">
          {matches.length ? `${matches.length} match${matches.length === 1 ? "" : "es"}` : "No exact matches"} ·{" "}
          {q.source === "model" ? "understood by on-device AI" : "understood on this device"}
        </h2>
        {chips.length > 0 && (
          <ul className={styles.chips} aria-label="What MyFAST understood">
            {chips.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
      </div>

      {channel && (q.wantsChannel || matches.length >= 2) && <ChannelCard channel={channel} prominent={q.wantsChannel} />}

      {matches.length > 0 ? (
        <ol className={styles.list}>
          {matches.map((m) => (
            <TitleCard key={m.title.id} match={m} nowMs={nowMs} />
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>Nothing in the library fits all of that. Try loosening one part, or see the near misses below.</p>
      )}

      {near.length > 0 && matches.length < 4 && (
        <details className={styles.near}>
          <summary>Close, but not quite ({near.length})</summary>
          <ul>
            {near.map((n) => (
              <li key={n.title.id}>
                <strong>{n.title.title}</strong>: {n.excluded}.
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function TitleCard({ match, nowMs }) {
  const { title, reasons } = match;
  const notes = titleNotes[title.id];
  const next = nowMs ? nextAiring(title.id, nowMs) : null;
  const still = stillFor(title.id);
  return (
    <li className={styles.card}>
      <div className={styles.art}>{still && <Image src={still} alt="" fill sizes="(min-width: 800px) 280px, 100vw" placeholder="blur" />}</div>
      <div className={styles.body}>
        <h3 className={styles.cardTitle}>{title.title}</h3>
        <p className={`tabular ${styles.meta}`}>
          {title.year} · {formatRuntime(title.runtimeSec)} · {DIALOGUE[notes.dialogue]} · {AUDIENCE[notes.audience]}
        </p>
        {reasons.length > 0 && (
          <ul className={styles.reasons} aria-label="Why it matches">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        <p className={styles.synopsis}>{notes.synopsis}</p>
        {notes.warnings.length > 0 && (
          <p className={styles.warnings}>
            <span className="label">Content notes</span> {notes.warnings.join(" · ")}
          </p>
        )}
        {next && (
          <p className={styles.airs}>
            <Link href={`/?ch=${next.channel.id}`} className={styles.watch} data-nav>
              {next.onNow ? `Watch now on ${channelLabel(next.channel)}` : `${channelLabel(next.channel)} at ${formatClock(next.airing.startMs)}`}
            </Link>
            {!next.onNow && <span className={styles.inTime}>{formatIn(next.airing.startMs - nowMs)}</span>}
          </p>
        )}
      </div>
    </li>
  );
}

function ChannelCard({ channel, prominent }) {
  const [going, setGoing] = useState(false);
  const router = useRouter();
  const total = channel.items.reduce((s, it) => s + it.durationSec, 0);
  async function goLive() {
    setGoing(true);
    const payload = await encodeUserChannel(channel);
    router.push(`/c?new=1#${payload}`);
  }
  return (
    <section className={styles.channel} data-tint={channel.tint} data-prominent={prominent || undefined} aria-labelledby="built-channel">
      <div>
        <p className="label">{prominent ? "Your channel is ready" : "Or watch them back to back"}</p>
        <h3 id="built-channel" className={`display ${styles.channelName}`}>
          {channel.name}
        </h3>
        <p className={`tabular ${styles.meta}`}>
          {channel.items.length} films · {formatRuntime(total)} a loop · starts the moment you go live
        </p>
      </div>
      <ol className={styles.order}>
        {channel.items.map((it) => (
          <li key={it.url}>
            <span>{it.title}</span>
            <span className="tabular">{formatRuntime(it.durationSec)}</span>
          </li>
        ))}
      </ol>
      <button type="button" className={styles.goLive} onClick={goLive} disabled={going} data-nav>
        {going ? "Going live…" : "Go live"}
      </button>
    </section>
  );
}
