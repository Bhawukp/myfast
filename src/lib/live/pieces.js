/**
 * Programme slots → on-air pieces. A live channel's slot for one programme is what really goes out:
 *
 *   [ad pod]  [ident]  [programme part 1]  [break-out bumper] [ad pod] [break-in bumper]  [part 2] …
 *
 * The opening pod plays at every junction between programmes; mid-programme breaks fall every
 * `breakEverySec` of programme time, cut on a segment boundary, and never in the last stretch of a film.
 * Pods are filled from the house inventory by a deterministic rotation, so every viewer (and every
 * server) sees the same spot in the same break, the way linear TV works.
 *
 * Pure and shared: the server stitches playlists from these pieces and the client uses the same pieces
 * to show "Ad 1 of 2", fire beacons and mark breaks on the progress bar. Splits are exact because every
 * house-format video segment lasts SEGMENT_SEC except the last (checked by the media-index test).
 *
 * @typedef {{
 *   kind: "programme" | "ad" | "ident" | "bumper", mediaId: string, startSec: number, durationSec: number,
 *   seg: [number, number | null], contentFromSec?: number,
 *   ad?: { id: string, index: number, count: number, breakIndex: number, podSec: number }
 * }} Piece
 * @typedef {{ breakEverySec: number, podSec: number, inventory?: string[] } | null} AdPolicy
 * @typedef {{ ident?: string, breakOut?: string, breakIn?: string }} Branding
 */

export const SEGMENT_SEC = 4;
const MS = 1000;

const round3 = (x) => Math.round(x * MS) / MS;

/** A small stable hash so rotations differ between channels but never between requests. */
export function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Fills one pod: consecutive spots from the rotation until the pod length is reached (at least one). */
export function podFor(inventory, durations, podSec, seed) {
  const usable = inventory.filter((id) => durations[id] > 0);
  if (!usable.length || !(podSec > 0)) return [];
  const pod = [];
  let total = 0;
  for (let i = 0; pod.length < usable.length && (pod.length === 0 || total + 1 < podSec); i++) {
    const id = usable[(seed + i) % usable.length];
    pod.push(id);
    total += durations[id];
  }
  return pod;
}

/**
 * Pieces for one programme slot.
 * @param {{ channelId: string, index: number, titleId: string, runtimeSec: number, policy: AdPolicy,
 *   inventory: string[], branding: Branding, durations: Record<string, number> }} o
 * @returns {{ pieces: Piece[], slotSec: number }}
 */
export function slotPieces({ channelId, index, titleId, runtimeSec, policy, inventory, branding = {}, durations }) {
  const pieces = [];
  let at = 0;
  let breakIndex = 0;
  // Each break continues the rotation where the last one stopped, so consecutive breaks differ.
  let cursor = hashString(channelId) + index * 7;
  const has = (id) => !!id && durations[id] > 0;
  const push = (p) => {
    pieces.push({ ...p, startSec: round3(at) });
    at += p.durationSec;
  };
  const addPod = () => {
    const pod = podFor(inventory, durations, policy.podSec, cursor);
    cursor += pod.length;
    const podSec = round3(pod.reduce((s, id) => s + durations[id], 0));
    pod.forEach((id, i) =>
      push({ kind: "ad", mediaId: id, durationSec: durations[id], seg: [0, null], ad: { id, index: i + 1, count: pod.length, breakIndex, podSec } }),
    );
    breakIndex++;
    return pod.length > 0;
  };
  const clip = (kind, id) => has(id) && push({ kind, mediaId: id, durationSec: durations[id], seg: [0, null] });

  const ads = !!policy && inventory.some((id) => durations[id] > 0);
  if (ads) addPod();
  clip("ident", branding.ident);

  // Mid-programme cut points, on segment boundaries, leaving at least a minute (or one break interval) after.
  const cuts = [];
  if (ads) {
    const tail = Math.min(60, policy.breakEverySec);
    for (let k = 1; ; k++) {
      const seg = Math.floor((k * policy.breakEverySec) / SEGMENT_SEC);
      if (runtimeSec - seg * SEGMENT_SEC < tail) break;
      cuts.push(seg);
    }
  }
  let from = 0;
  for (const cut of [...cuts, null]) {
    const fromSec = from * SEGMENT_SEC;
    const durationSec = cut == null ? round3(runtimeSec - fromSec) : (cut - from) * SEGMENT_SEC;
    push({ kind: "programme", mediaId: titleId, durationSec, seg: [from, cut], contentFromSec: fromSec });
    if (cut == null) break;
    clip("bumper", branding.breakOut);
    addPod();
    clip("bumper", branding.breakIn);
    from = cut;
  }
  return { pieces, slotSec: round3(at) };
}

/** The piece on air `atMs` into an airing (or null outside it), with how far into the piece. */
export function pieceAt(airing, atMs) {
  const pieces = airing?.item?.pieces;
  if (!pieces) return null;
  const sec = (atMs - airing.startMs) / MS;
  if (sec < 0 || sec >= airing.item.durationSec) return null;
  let lo = 0;
  let hi = pieces.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (pieces[mid].startSec <= sec) lo = mid;
    else hi = mid - 1;
  }
  const piece = pieces[lo];
  return { piece, index: lo, intoSec: sec - piece.startSec };
}

/** The current ad break around a piece: first/last ad pieces of the pod and its time remaining. */
export function podAround(airing, index, intoSec) {
  const pieces = airing.item.pieces;
  let first = index;
  while (first > 0 && pieces[first - 1].kind === "ad") first--;
  let last = index;
  while (last < pieces.length - 1 && pieces[last + 1].kind === "ad") last++;
  const end = pieces[last].startSec + pieces[last].durationSec;
  return { first, last, remainingSec: Math.max(0, end - (pieces[index].startSec + intoSec)) };
}

/** Programme time (seconds of the film itself) shown `atMs` into the airing, or null during a break. */
export function contentSecAt(airing, atMs) {
  const hit = pieceAt(airing, atMs);
  if (!hit || hit.piece.kind !== "programme") return null;
  return hit.piece.contentFromSec + hit.intoSec;
}
