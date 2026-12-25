"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getAdLog, getServerAdLog, recordAdEvent, subscribeAdLog, trackSpot } from "@/lib/adBeacons.js";
import { useNow } from "@/lib/clock.js";
import { adFor, builtinById } from "@/lib/lineup.js";
import { pieceAt, podAround } from "@/lib/live/pieces.js";
import { formatRuntime } from "@/lib/manifest.js";
import { MEDIA_BASE_URL } from "@/lib/media.js";
import { airingAt, nextAiring } from "@/lib/schedule.js";
import styles from "./adlab.module.css";

const LAB = builtinById["ad-lab"];
const IMA_SDK = "https://imasdk.googleapis.com/js/sdkloader/ima3.js";
// Google's public IMA sample tag: VMAP with a pre-roll, a mid-roll at 0:15 and a post-roll.
const VMAP_TAG =
  "https://pubads.g.doubleclick.net/gampad/ads?iu=/21775744923/external/vmap_ad_samples&sz=640x480&cust_params=sample_ar%3Dpremidpost&ciu_szs=300x250&gdfp_req=1&ad_rule=1&output=vmap&unviewed_position_start=1&env=vp&impl=s&cmsid=496&vid=short_onecue&correlator=";
const AD_HOSTS = /doubleclick\.net|googlesyndication\.com|imasdk\.googleapis\.com|googlevideo\.com|gvt1\.com|googleadservices\.com/;

const METHODS = {
  ssai: {
    label: "Server-side",
    short: "SSAI",
    title: "Stitched into the stream",
    blurb: "Spots are segments of the live playlist itself, cued with SCTE-35. One stream, one player, no seams.",
  },
  interstitial: {
    label: "HLS Interstitials",
    short: "Interstitials",
    title: "Announced in the playlist",
    blurb: "The same breaks, signalled as EXT-X-DATERANGE interstitials. Shaka plays the spots as separate assets and resumes after them.",
  },
  csai: {
    label: "Client-side",
    short: "CSAI",
    title: "Requested by the player",
    blurb: "The page loads Google's IMA SDK, fetches a VMAP/VAST ad tag and pauses the film to play each ad on top.",
  },
};

let imaPromise = null;
function loadIma() {
  if (window.google?.ima) return Promise.resolve();
  imaPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = IMA_SDK;
    s.async = true;
    const timer = setTimeout(() => reject(new Error("timeout")), 8000);
    s.onload = () => (clearTimeout(timer), window.google?.ima ? resolve() : reject(new Error("no ima")));
    s.onerror = () => (clearTimeout(timer), reject(new Error("blocked")));
    document.head.append(s);
  }).catch((err) => {
    imaPromise = null;
    throw err;
  });
  return imaPromise;
}

const EVENT_NAMES = {
  "ad-impression": "impression",
  "ad-started": "start",
  "ad-first-quartile": "firstQuartile",
  "ad-midpoint": "midpoint",
  "ad-third-quartile": "thirdQuartile",
  "ad-complete": "complete",
};

export function AdLab() {
  const [metrics, setMetrics] = useState({});
  const report = (kind) => (m) => setMetrics((all) => ({ ...all, [kind]: { ...all[kind], ...m } }));
  return (
    <div className={styles.page}>
      <header className={`shell ${styles.head}`}>
        <p className="label">Ad Lab</p>
        <h1 className={`display ${styles.title}`}>Three ways to put an ad in a stream</h1>
        <p className={styles.lede}>
          Free TV is paid for by ad breaks. Here is the same kind of break delivered three ways, measured live in your browser.
          Start any panel, or all three, and watch what happens at the seams.
        </p>
        <NextBreak />
      </header>

      <div className={`shell ${styles.grid}`}>
        {Object.keys(METHODS).map((kind) => (
          <LabPanel key={kind} kind={kind} onMetrics={report(kind)} />
        ))}
      </div>

      <div className={`shell ${styles.lower}`}>
        <Comparison metrics={metrics} />
        <BeaconLog />
      </div>
    </div>
  );
}

/** When the Ad Lab channel's next break starts (by the schedule; the picture runs ~15 s behind). */
function NextBreak() {
  const nowMs = useNow(1000);
  if (nowMs == null || !LAB) return <p className={styles.next}>&nbsp;</p>;
  let airing = airingAt(LAB, nowMs);
  let next = null;
  for (let n = 0; n < 3 && !next; n++, airing = nextAiring(LAB, airing)) {
    for (const p of airing.item.pieces) {
      const at = airing.startMs + p.startSec * 1000;
      if (p.kind === "ad" && p.ad.index === 1 && at > nowMs) {
        next = { at, podSec: p.ad.podSec };
        break;
      }
    }
  }
  const hit = pieceAt(airingAt(LAB, nowMs), nowMs);
  return (
    <p className={`tabular ${styles.next}`}>
      <span className={styles.nextDot} data-on={hit?.piece.kind === "ad" || undefined} aria-hidden="true" />
      {hit?.piece.kind === "ad"
        ? "A break is on air now on the lab channel"
        : next
          ? `Next break on the lab channel in ${formatRuntime((next.at - nowMs) / 1000)} (${Math.round(next.podSec)} s)`
          : ""}
    </p>
  );
}

function LabPanel({ kind, onMetrics }) {
  const method = METHODS[kind];
  const videoRef = useRef(null);
  const adRef = useRef(null);
  const playerRef = useRef(null);
  const [status, setStatus] = useState("idle"); // idle | loading | playing | blocked | error
  const [note, setNote] = useState("");
  const [ad, setAd] = useState(null);
  const [m, setM] = useState({ startupMs: null, stalls: 0, stallMs: 0, seams: 0, seamStalls: 0, seamGapMs: null, adRequests: 0 });
  const update = (patch) =>
    setM((prev) => {
      const next = { ...prev, ...(typeof patch === "function" ? patch(prev) : patch) };
      onMetrics(next);
      return next;
    });

  useEffect(
    () => () => {
      playerRef.current?.destroy();
      playerRef.current = null;
    },
    [],
  );

  // CSAI: count requests to ad servers (they're what blockers block and what costs startup time).
  useEffect(() => {
    if (kind !== "csai" || status === "idle" || typeof PerformanceObserver === "undefined") return;
    const obs = new PerformanceObserver((list) => {
      const n = list.getEntries().filter((e) => AD_HOSTS.test(e.name)).length;
      if (n) update((p) => ({ adRequests: p.adRequests + n }));
    });
    obs.observe({ type: "resource", buffered: true });
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, status === "idle"]);

  async function start() {
    if (status !== "idle" && status !== "error" && status !== "blocked") return;
    setStatus("loading");
    setNote("");
    const t0 = performance.now();
    const video = videoRef.current;
    let stallStart = 0;
    let pauseRequestedAt = 0;
    let resumeRequestedAt = 0;
    let lastPiece = null;
    let seamAt = -Infinity;
    const seam = () => {
      seamAt = performance.now();
      update((p) => ({ seams: p.seams + 1 }));
    };
    video.onwaiting = () => {
      stallStart = performance.now();
      if (stallStart - seamAt < 2000) update((p) => ({ seamStalls: p.seamStalls + 1 }));
    };
    video.onplaying = () => {
      if (stallStart) {
        const ms = performance.now() - stallStart;
        update((p) => ({ stalls: p.stalls + 1, stallMs: p.stallMs + ms }));
        stallStart = 0;
      }
      if (resumeRequestedAt) {
        const gap = performance.now() - resumeRequestedAt;
        update((p) => ({ seamGapMs: Math.max(p.seamGapMs ?? 0, gap) }));
        resumeRequestedAt = 0;
      }
      setStatus((s) => (s === "loading" ? "playing" : s));
      update((p) => (p.startupMs == null ? { startupMs: Math.round(performance.now() - t0) } : {}));
    };

    try {
      const mod = await import("shaka-player");
      const shaka = mod.Player ? mod : mod.default;
      shaka.polyfill.installAll();
      const player = new shaka.Player();
      await player.attach(video);
      playerRef.current = player;
      player.configure({ streaming: { bufferingGoal: 20 } });
      const adManager = player.getAdManager();
      const U = shaka.ads.Utils;

      if (kind !== "ssai") {
        adManager.setContainers(adRef.current, null);
        const shown = new Map();
        const onAdEvent = (e) => {
          const event = EVENT_NAMES[e.type];
          const a = e.ad ?? adManager.getCurrentAd?.();
          const adId = (a?.getAdId?.() || a?.getCreativeAdId?.() || "ad").toString().slice(0, 40);
          if (event) recordAdEvent({ source: kind, adId, event, instance: `${kind}:${adId}:${shown.get(adId) ?? 0}` });
          if (e.type === U.AD_STARTED) {
            shown.set(adId, (shown.get(adId) ?? 0) + 1);
            setAd(a ?? {});
            seam();
            if (pauseRequestedAt) {
              update((p) => ({ seamGapMs: Math.max(p.seamGapMs ?? 0, performance.now() - pauseRequestedAt) }));
              pauseRequestedAt = 0;
            }
          }
          if (e.type === U.AD_STOPPED || e.type === U.AD_COMPLETE) setAd(null);
          if (e.type === U.AD_CONTENT_PAUSE_REQUESTED) pauseRequestedAt = performance.now();
          if (e.type === U.AD_CONTENT_RESUME_REQUESTED) {
            resumeRequestedAt = performance.now();
            seam();
          }
          if (e.type === U.AD_ERROR) setNote("The ad server returned an error; the film carries on without the ad.");
        };
        for (const type of [...Object.keys(EVENT_NAMES), U.AD_STOPPED, U.AD_CONTENT_PAUSE_REQUESTED, U.AD_CONTENT_RESUME_REQUESTED, U.AD_ERROR]) {
          adManager.addEventListener(type, onAdEvent);
        }
      }

      if (kind === "csai") {
        try {
          await loadIma();
        } catch {
          setStatus("blocked");
          setNote("The IMA SDK couldn't load (an ad blocker or network filter, most likely). Client-side ads simply don't happen.");
        }
        await player.load(`${MEDIA_BASE_URL}/charge/master.m3u8`);
        if (window.google?.ima) {
          const req = new window.google.ima.AdsRequest();
          req.adTagUrl = VMAP_TAG + Date.now();
          adManager.requestClientSideAds(req);
        }
      } else {
        await player.load(kind === "ssai" ? "/live/ad-lab/master.m3u8" : "/live/ad-lab/interstitial.m3u8");
      }
      video.muted = true;
      await video.play().catch(() => {});

      if (kind === "ssai") {
        // Stitched: the spot on screen is a function of the picture's wall-clock time.
        video.ontimeupdate = () => {
          const ms = player.getPlayheadTimeAsDate?.()?.getTime();
          if (!ms) return;
          const airing = airingAt(LAB, ms);
          const hit = pieceAt(airing, ms);
          if (!hit) return;
          const key = `${airing.key}:${hit.index}`;
          if (lastPiece && key !== lastPiece) seam();
          lastPiece = key;
          if (hit.piece.kind === "ad") {
            trackSpot({ channelId: LAB.id, airingKey: airing.key, pieceIndex: hit.index, adId: hit.piece.ad.id, progress: hit.intoSec / hit.piece.durationSec });
            setAd({ ssai: true, ...hit.piece.ad, remaining: podAround(airing, hit.index, hit.intoSec).remainingSec });
          } else setAd(null);
        };
      }
    } catch (err) {
      setStatus("error");
      setNote(`Playback failed${err?.code ? ` (Shaka ${err.code})` : ""}.`);
    }
  }

  const adLabel = ad
    ? ad.ssai
      ? `Ad ${ad.index} of ${ad.count} · ${adFor(ad.id)?.advertiser ?? ad.id} · ${formatRuntime(Math.ceil(ad.remaining))}`
      : `Ad${ad.getSequenceLength?.() > 1 ? ` ${ad.getPositionInSequence?.()} of ${ad.getSequenceLength?.()}` : ""}`
    : null;

  return (
    <section className={styles.panel} data-kind={kind} aria-labelledby={`lab-${kind}`}>
      <p className={`label ${styles.kicker}`}>{method.label}</p>
      <h2 id={`lab-${kind}`} className={styles.panelTitle}>
        {method.title}
      </h2>
      <p className={styles.blurb}>{method.blurb}</p>
      <div className={styles.screen}>
        <video ref={videoRef} className={styles.video} playsInline muted />
        <div ref={adRef} className={styles.adLayer} />
        {adLabel && (
          <p className={`tabular ${styles.adBadge}`} role="status">
            <span className={styles.adChip}>Ad</span>
            {adLabel.replace(/^Ad ?/, "") || "Playing"}
          </p>
        )}
        {status === "idle" && (
          <button type="button" className={styles.start} onClick={start} data-nav>
            <span className={styles.startIcon} aria-hidden="true">▶</span>
            Start {method.short}
          </button>
        )}
        {status === "loading" && <p className={styles.loading}>Tuning…</p>}
      </div>
      {note && (
        <p className={styles.note} role="status">
          {note}
        </p>
      )}
      <dl className={styles.metrics}>
        <div>
          <dt>Startup</dt>
          <dd className="tabular">{m.startupMs != null ? `${(m.startupMs / 1000).toFixed(2)} s` : "–"}</dd>
        </div>
        <div>
          <dt>Seams · stalled</dt>
          <dd className="tabular">
            {m.seams} · {m.seamStalls}
          </dd>
        </div>
        <div>
          <dt>Worst switch</dt>
          <dd className="tabular">{kind === "ssai" ? "0 ms, one stream" : m.seamGapMs != null ? `${Math.round(m.seamGapMs)} ms` : "–"}</dd>
        </div>
        <div>
          <dt>Stalls</dt>
          <dd className="tabular">{m.stalls ? `${m.stalls} · ${(m.stallMs / 1000).toFixed(1)} s` : "0"}</dd>
        </div>
        <div>
          <dt>Ad-server requests</dt>
          <dd className="tabular">{kind === "csai" ? m.adRequests : kind === "interstitial" ? "playlist only" : "none"}</dd>
        </div>
      </dl>
    </section>
  );
}

const ROWS = [
  ["Where the ad is inserted", "Origin, in the live playlist", "Playlist marks the break; player fetches the spots", "Player, from an ad server"],
  ["Ad blockers", "Can't tell ads from the show", "Spots come from the same host; hard to block", "Block the SDK and the ads vanish"],
  ["Seams", "None: one continuous stream", "Player switches assets, then snaps back", "Pause film, load SDK UI, play, resume"],
  ["Works in VLC, Safari, smart TVs", "Yes, any HLS/DASH player", "Players with interstitial support", "Only where the SDK runs"],
  ["Per-viewer targeting", "Needs a manifest per viewer", "Yes, asset list per request", "Yes"],
  ["Measurement", "Player beacons from cues (this page)", "Player beacons per asset", "SDK fires VAST pixels"],
];

function Comparison({ metrics }) {
  const fmt = (k) => {
    const x = metrics[k];
    if (!x) return "not started";
    const start = x.startupMs != null ? `${(x.startupMs / 1000).toFixed(1)} s to first frame` : "starting";
    const seams = `${x.seams} seam${x.seams === 1 ? "" : "s"}, ${x.seamStalls} stalled`;
    const sw = x.seamGapMs != null ? ` · worst switch ${Math.round(x.seamGapMs)} ms` : "";
    return `${start} · ${seams}${sw}`;
  };
  return (
    <section className={styles.compare} aria-labelledby="compare-title">
      <h2 id="compare-title" className={`display ${styles.sectionTitle}`}>
        Side by side
      </h2>
      <div className={styles.tableWrap} role="region" aria-labelledby="compare-title" tabIndex={0}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">Aspect</span>
              </th>
              {Object.values(METHODS).map((x) => (
                <th key={x.short} scope="col">
                  {x.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className={styles.measured}>
              <th scope="row">Measured here, now</th>
              {Object.keys(METHODS).map((k) => (
                <td key={k} className="tabular">
                  {fmt(k)}
                </td>
              ))}
            </tr>
            {ROWS.map(([label, ...cells]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {cells.map((c, i) => (
                  <td key={i}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const timeWithSeconds = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const SOURCE_LABEL = { ssai: "SSAI", interstitial: "Interstitial", csai: "CSAI" };

function BeaconLog() {
  const log = useSyncExternalStore(subscribeAdLog, getAdLog, getServerAdLog);
  const recent = log.slice(-14).reverse();
  return (
    <section className={styles.log} aria-labelledby="log-title">
      <h2 id="log-title" className={`display ${styles.sectionTitle}`}>
        Beacons
      </h2>
      <p className={styles.logNote}>
        Every spot reports the standard VAST events (impression, start, quartiles, complete). Stitched spots send theirs to{" "}
        <code>/api/beacon</code>; open your network panel to see them go.
      </p>
      {recent.length ? (
        <ol className={styles.events}>
          {recent.map((e, i) => (
            <li key={`${e.at}-${i}`} data-source={e.source}>
              <span className={`tabular ${styles.eventTime}`}>{timeWithSeconds.format(e.at)}</span>
              <span className={styles.eventSource}>{SOURCE_LABEL[e.source]}</span>
              <span className={styles.eventName}>{e.event}</span>
              <span className={styles.eventAd}>{adFor(e.adId)?.headline ?? e.adId}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>No beacons yet. Start a panel and wait for a break.</p>
      )}
    </section>
  );
}
