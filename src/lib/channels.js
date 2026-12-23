export const TINTS = ["yellow", "cyan", "green", "magenta", "red", "blue"];

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Validates a channel lineup against the library. Returns human-readable problems;
 * an empty array means the lineup is valid.
 * @param {import("@/content/channels.js").Channel[]} channels
 * @param {Record<string, import("@/content/library.js").Title>} titlesById
 */
export function validateChannels(channels, titlesById) {
  const problems = [];
  const ids = new Set();
  const numbers = new Set();

  for (const ch of channels) {
    const at = `channel "${ch.id ?? "?"}"`;
    if (!ID_RE.test(ch.id ?? "")) problems.push(`${at}: id must be kebab-case`);
    if (ids.has(ch.id)) problems.push(`${at}: duplicate id`);
    ids.add(ch.id);

    if (!Number.isInteger(ch.number) || ch.number < 1 || ch.number > 999) problems.push(`${at}: number must be an integer 1–999`);
    if (numbers.has(ch.number)) problems.push(`${at}: duplicate channel number ${ch.number}`);
    numbers.add(ch.number);

    if (!ch.name?.trim()) problems.push(`${at}: name is required`);
    if (!/^[A-Z]{2,4}$/.test(ch.callSign ?? "")) problems.push(`${at}: callSign must be 2–4 capital letters`);
    if (!TINTS.includes(ch.tint)) problems.push(`${at}: tint must be one of ${TINTS.join(", ")}`);
    if (!Number.isFinite(Date.parse(ch.epoch ?? "")) || !/Z$/.test(ch.epoch ?? "")) problems.push(`${at}: epoch must be an ISO date in UTC (ending in Z)`);

    if (!Array.isArray(ch.playlist) || ch.playlist.length === 0) {
      problems.push(`${at}: playlist needs at least one title`);
    } else {
      for (const titleId of ch.playlist) {
        const title = titlesById[titleId];
        if (!title) problems.push(`${at}: unknown title "${titleId}"`);
        else if (title.status !== "ready") problems.push(`${at}: title "${titleId}" is not packaged yet`);
      }
    }

    if (ch.adPolicy !== null) {
      const { breakEverySec, podSec } = ch.adPolicy ?? {};
      if (!(breakEverySec >= 60)) problems.push(`${at}: adPolicy.breakEverySec must be at least 60`);
      if (!(podSec > 0 && podSec <= 180)) problems.push(`${at}: adPolicy.podSec must be 1–180`);
    }
  }
  return problems;
}

/** The stream the scheduler plays: the first listed. Titles list streams in order of preference. */
export function preferredStream(title) {
  return title?.streams?.[0] ?? null;
}

/** A title's identity colour: the channel it airs on first, otherwise a stable pick from its id. */
export function titleTint(titleId, lineup) {
  const airing = lineup.find((c) => c.playlist.includes(titleId));
  if (airing) return airing.tint;
  let hash = 0;
  for (const ch of titleId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[hash % TINTS.length];
}
