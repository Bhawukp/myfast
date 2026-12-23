"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { BarsMark } from "@/components/BarsMark.js";
import { Watch, WatchSkeleton } from "@/components/Watch.js";
import { fromUserChannel } from "@/lib/lineup.js";
import { removeUserChannel, saveUserChannel, usePrefs } from "@/lib/prefs.js";
import { decodeUserChannel } from "@/lib/userChannels.js";
import styles from "./shared.module.css";

function subscribeHash(onChange) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

const readHash = () => location.hash.slice(1);

export function SharedChannel() {
  const payload = useSyncExternalStore(subscribeHash, readHash, () => "");
  const [state, setState] = useState({ payload: null, channel: null, error: null });
  const isNew = useSyncExternalStore(subscribeHash, () => new URLSearchParams(location.search).has("new"), () => false);

  useEffect(() => {
    let live = true;
    decodeUserChannel(payload)
      .then((channel) => live && setState({ payload, channel, error: null }))
      .catch((err) => live && setState({ payload, channel: null, error: err.message }));
    return () => {
      live = false;
    };
  }, [payload]);

  if (state.payload !== payload) return <WatchSkeleton />;
  if (state.error) return <BrokenLink message={payload ? state.error : "This page needs a channel link. Ask the person who shared it for the full link."} />;

  const guest = fromUserChannel(state.channel, payload);
  return <Watch guest={guest} guestBanner={<SharePanel guest={guest} channel={state.channel} payload={payload} isNew={isNew} />} />;
}

function BrokenLink({ message }) {
  return (
    <div className={`shell ${styles.broken}`}>
      <BarsMark className={styles.brokenBars} stretch />
      <p className="label">No signal</p>
      <h1 className={`display ${styles.brokenTitle}`}>This channel link doesn&rsquo;t work</h1>
      <p className={styles.brokenText}>{message}</p>
      <div className={styles.actions}>
        <Link href="/" className={styles.primary}>
          Watch MyFAST
        </Link>
        <Link href="/create" className={styles.secondary}>
          Make your own channel
        </Link>
      </div>
    </div>
  );
}

function SharePanel({ guest, channel, payload, isNew }) {
  const prefs = usePrefs();
  const saved = prefs.myChannels.some((c) => c.payload === payload);
  const [copied, setCopied] = useState(null);
  const link = `${location.origin}/c#${payload}`;
  const embed = `<iframe src="${location.origin}/embed#${payload}" title="${guest.name.replace(/"/g, "&quot;")} on MyFAST" width="960" height="540" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen style="border:0;aspect-ratio:16/9;width:100%;height:auto"></iframe>`;

  async function copy(what, text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      setCopied("error");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `${guest.name} on MyFAST`, text: `Watch ${guest.name}, live now on MyFAST`, url: link });
    } catch {
      // Cancelled by the user.
    }
  }

  return (
    <section className={styles.panel} data-tint={guest.tint} aria-labelledby="share-heading">
      <div className={styles.panelHead}>
        <div>
          <p className="label">{isNew ? "You're on air" : "Shared channel"}</p>
          <h2 id="share-heading" className={styles.panelTitle}>
            {isNew ? `${guest.name} is live` : guest.name}
          </h2>
          <p className={styles.panelText}>
            {isNew
              ? "Anyone with this link watches the same moment you do. The whole channel lives in the link, so there's nothing to keep running."
              : `${guest.tagline}. Save it to keep it in your channel list and guide.`}
          </p>
        </div>
        <div className={styles.panelButtons}>
          {saved ? (
            <button type="button" className={styles.secondary} onClick={() => removeUserChannel(payload)} data-nav>
              Remove from my channels
            </button>
          ) : (
            <button type="button" className={styles.primary} onClick={() => saveUserChannel(payload, channel)} data-nav>
              Save to my channels
            </button>
          )}
          <Link href={`/create#${payload}`} className={styles.secondary} data-nav>
            {isNew || saved ? "Edit" : "Remix"}
          </Link>
        </div>
      </div>

      <div className={styles.shareGrid}>
        <div className={styles.shareField}>
          <span className={styles.fieldLabel}>Link</span>
          <div className={styles.copyRow}>
            <input className={styles.code} value={link} readOnly onFocus={(e) => e.target.select()} aria-label="Channel link" />
            <button type="button" className={styles.copy} onClick={() => copy("link", link)} data-nav>
              {copied === "link" ? "Copied" : "Copy"}
            </button>
            {typeof navigator !== "undefined" && navigator.share && (
              <button type="button" className={styles.copy} onClick={share} data-nav>
                Share
              </button>
            )}
          </div>
        </div>
        <div className={styles.shareField}>
          <span className={styles.fieldLabel}>Embed on your site</span>
          <div className={styles.copyRow}>
            <input className={styles.code} value={embed} readOnly onFocus={(e) => e.target.select()} aria-label="Embed code" />
            <button type="button" className={styles.copy} onClick={() => copy("embed", embed)} data-nav>
              {copied === "embed" ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      </div>
      {copied === "error" && <p className={styles.panelText}>Couldn&rsquo;t reach the clipboard. Select the text and copy it manually.</p>}
    </section>
  );
}
