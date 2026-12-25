"use client";

import { useEffect, useMemo } from "react";
import { trackSpot } from "@/lib/adBeacons.js";
import { adFor } from "@/lib/lineup.js";
import { pieceAt, podAround } from "@/lib/live/pieces.js";

/**
 * What a stitched live channel is airing at the playhead, for the ad UI:
 * - `adBreak`: the spot on screen ({ ad, index, count, remainingSec }) or null outside breaks;
 * - `breaks`: where the airing's ad breaks sit, as fractions of the slot, for progress-bar markers;
 * - `kind`: "programme" | "ad" | "ident" | "bumper" | null, and `pieceIndex` within the slot.
 * Fires the spot's VAST beacons as the playhead crosses each quartile.
 */
export function useAdBreak(channel, airing, playheadMs) {
  const hit = channel?.live && airing?.item?.pieces && playheadMs != null ? pieceAt(airing, playheadMs) : null;
  const piece = hit?.piece ?? null;
  const onAd = piece?.kind === "ad";

  const breaks = useMemo(() => {
    const pieces = airing?.item?.pieces;
    if (!pieces || !channel?.hasAds) return [];
    const slot = airing.item.durationSec;
    const out = [];
    for (const p of pieces) {
      if (p.kind !== "ad") continue;
      const last = out.at(-1);
      if (last && Math.abs(last.end - p.startSec) < 0.01) last.end = p.startSec + p.durationSec;
      else out.push({ start: p.startSec, end: p.startSec + p.durationSec });
    }
    return out.map((b) => ({ from: b.start / slot, to: b.end / slot }));
  }, [airing, channel?.hasAds]);

  const progress = onAd ? hit.intoSec / piece.durationSec : null;
  useEffect(() => {
    if (progress == null) return;
    trackSpot({ channelId: channel.id, airingKey: airing.key, pieceIndex: hit.index, adId: piece.ad.id, progress });
  }, [progress, channel?.id, airing?.key, hit?.index, piece?.ad?.id]);

  const adBreak = onAd
    ? {
        ad: adFor(piece.ad.id),
        index: piece.ad.index,
        count: piece.ad.count,
        remainingSec: podAround(airing, hit.index, hit.intoSec).remainingSec,
      }
    : null;
  return { adBreak, breaks, kind: piece?.kind ?? null, pieceIndex: hit?.index ?? null };
}
