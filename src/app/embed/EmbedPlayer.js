"use client";

import { useEffect, useState } from "react";
import { Player } from "@/components/Player.js";
import { stillFor } from "@/content/stills.js";
import { useNow } from "@/lib/clock.js";
import { builtinById, builtinLineup, channelLabel, fromUserChannel } from "@/lib/lineup.js";
import { usePrefs, setPrefs } from "@/lib/prefs.js";
import { useAiring } from "@/lib/useAiring.js";
import { decodeUserChannel } from "@/lib/userChannels.js";
import styles from "./embed.module.css";

function resolveFromLocation() {
  const hash = location.hash.slice(1);
  if (hash) return decodeUserChannel(hash).then((c) => fromUserChannel(c, hash));
  const id = new URLSearchParams(location.search).get("ch");
  return Promise.resolve(id && Object.hasOwn(builtinById, id) ? builtinById[id] : builtinLineup[0]);
}

export function EmbedPlayer() {
  const [state, setState] = useState({ channel: null, error: null });

  useEffect(() => {
    resolveFromLocation()
      .then((channel) => setState({ channel, error: null }))
      .catch((err) => setState({ channel: null, error: err.message }));
  }, []);

  if (state.error) return <p className={styles.error}>{state.error}</p>;
  if (!state.channel) return <div className={styles.blank} />;
  return <EmbeddedChannel channel={state.channel} />;
}

function EmbeddedChannel({ channel }) {
  const prefs = usePrefs();
  const nowMs = useNow(1000);
  const { airing, startAt, advance } = useAiring(channel, nowMs);
  const item = airing?.item;
  const watchUrl = channel.kind === "user" ? `/c#${channel.payload}` : `/?ch=${channel.id}`;

  return (
    <div className={styles.frame} data-tint={channel.tint}>
      <Player
        src={item?.url}
        protocol={item?.protocol}
        loadKey={airing?.key}
        startAt={startAt}
        liveStartMs={airing?.startMs ?? null}
        onEnded={advance}
        label={channelLabel(channel)}
        poster={item?.titleId ? stillFor(item.titleId) : null}
        sound={{ on: prefs.soundOn, volume: prefs.volume }}
        onSoundChange={({ on, volume }) => setPrefs({ soundOn: on, volume })}
        overlay={
          item && (
            <p className={styles.bug}>
              <span className="tabular">{channel.number}</span> {item.title}
            </p>
          )
        }
      />
      <a className={styles.brand} href={watchUrl} target="_blank" rel="noopener">
        Watch on <strong>MyFAST</strong> ↗
      </a>
    </div>
  );
}
