/**
 * "Ask MyFAST": natural-language search and channel building over the library, on the viewer's device.
 *
 * A request becomes a small, explicit query ({ maxSec, moods, dialogue, audience, topics, … }) and every
 * title is scored against it with human-readable reasons. The query comes from Chrome's built-in Prompt API
 * when it exists (lib/askModel.js), otherwise from the deterministic parser here, so search always works,
 * offline and for free. Kept free of "@/" imports so it is unit-testable in Node.
 *
 * @typedef {{ maxSec?: number, minSec?: number, moods: string[], avoidMoods: string[], dialogue?: "none"|"little"|"lots",
 *   audience?: "all"|"older-kids"|"teens", topics: string[], wantsChannel: boolean, name?: string }} AskQuery
 */
import { MOODS } from "../content/titleNotes.js";

const MOOD_WORDS = {
  funny: ["funny", "comedy", "comedies", "laugh", "laughs", "hilarious", "silly", "lighthearted", "light-hearted", "goofy", "fun"],
  heartwarming: ["heartwarming", "wholesome", "sweet", "cute", "uplifting", "feel-good", "feel good", "cozy", "cosy"],
  sad: ["sad", "tearjerker", "emotional", "moving", "melancholy", "cry"],
  tense: ["tense", "thrilling", "thriller", "suspense", "gripping", "intense"],
  scary: ["scary", "horror", "spooky", "creepy", "halloween", "frightening"],
  epic: ["epic", "adventure", "quest", "grand", "beautiful", "stunning", "gorgeous"],
  weird: ["weird", "strange", "surreal", "trippy", "odd", "bizarre", "mind-bending", "dreamlike"],
  action: ["action", "fight", "fights", "exciting", "chase", "explosions"],
  chill: ["chill", "relaxing", "calm", "gentle", "easy", "background", "lazy", "sunday"],
};

const TOPIC_WORDS = {
  "sci-fi": ["sci-fi", "scifi", "sci fi", "science fiction", "space", "future", "futuristic", "robot", "robots", "cyberpunk"],
  animals: ["animal", "animals", "pets", "creatures"],
  fantasy: ["fantasy", "magic", "magical", "dragon", "dragons", "fairy"],
  robots: ["robot", "robots", "droid", "droids", "android", "machine", "machines"],
};

const STOP = new Set(
  "a an the and or of for to me my us we i some something anything stuff film films movie movies show shows watch want play put on in with without that is are be it its make build give channel channels night evening tonight please just about like really very no not any minutes minute min mins hour hours long short quick bit kind sort under over less more than around".split(
    " ",
  ),
);

const has = (text, words) => words.some((w) => new RegExp(`(^|[^a-z])${w.replace(/[-]/g, "[- ]?")}($|[^a-z])`).test(text));

/** Deterministic natural-language → AskQuery. */
export function parseQuery(input) {
  const text = ` ${String(input).toLowerCase().replace(/[’']/g, "'")} `;
  /** @type {AskQuery} */
  const q = { moods: [], avoidMoods: [], topics: [], wantsChannel: false };

  const num = /(?:under|less than|shorter than|max(?:imum)?|up to|within|no more than)\s+(\d+)\s*(?:m|min|mins|minutes)\b/.exec(text);
  const over = /(?:over|more than|longer than|at least)\s+(\d+)\s*(?:m|min|mins|minutes)\b/.exec(text);
  if (num) q.maxSec = Number(num[1]) * 60;
  else if (has(text, ["short", "quick", "bite-size", "bite size", "tiny", "brief"])) q.maxSec = 8 * 60;
  if (over) q.minSec = Number(over[1]) * 60;
  else if (has(text, ["long", "longer", "feature"])) q.minSec = 10 * 60;

  if (/(no|without|zero|little|minimal)\s+(dialogue|talking|words|speech|language barrier)|wordless|silent|non-verbal|nonverbal|any language/.test(text)) {
    q.dialogue = /little|minimal/.test(text) ? "little" : "none";
  } else if (/(lots of|plenty of|with)\s+(dialogue|talking)/.test(text)) q.dialogue = "lots";

  if (has(text, ["kids", "kid", "children", "child", "family", "toddler", "toddlers", "all ages", "safe"])) q.audience = "all";

  for (const [mood, words] of Object.entries(MOOD_WORDS)) {
    const neg = new RegExp(`(not|no|nothing|without|avoid|isn't|never)\\s+(too\\s+)?(${words.join("|")})`).test(text);
    if (neg) q.avoidMoods.push(mood);
    else if (has(text, words)) q.moods.push(mood);
  }
  if (q.audience === "all" && !q.moods.includes("scary")) q.avoidMoods.push("scary");

  for (const [topic, words] of Object.entries(TOPIC_WORDS)) if (has(text, words)) q.topics.push(topic);
  const known = new Set([...Object.values(MOOD_WORDS).flat(), ...Object.values(TOPIC_WORDS).flat()]);
  for (const w of text.match(/[a-z][a-z-]{2,}/g) ?? []) if (!STOP.has(w) && !known.has(w) && !q.topics.includes(w)) q.topics.push(w);

  q.wantsChannel = /\b(make|build|create|start|give me|put together)\b.*\bchannel\b|\bchannel (of|for|with)\b|\bmarathon\b/.test(text);
  q.avoidMoods = [...new Set(q.avoidMoods)];
  return q;
}

/** Normalises a query from any source (e.g. the Prompt API) into a safe AskQuery. */
export function cleanQuery(raw) {
  const q = raw && typeof raw === "object" ? raw : {};
  const list = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === "string").map((s) => s.toLowerCase().slice(0, 40)).slice(0, 12) : []);
  const sec = (x) => (Number.isFinite(x) && x > 0 && x < 6 * 3600 ? x : undefined);
  return {
    maxSec: sec(q.maxSec),
    minSec: sec(q.minSec),
    moods: list(q.moods).filter((m) => MOODS.includes(m)),
    avoidMoods: list(q.avoidMoods).filter((m) => MOODS.includes(m)),
    dialogue: ["none", "little", "lots"].includes(q.dialogue) ? q.dialogue : undefined,
    audience: ["all", "older-kids", "teens"].includes(q.audience) ? q.audience : undefined,
    topics: list(q.topics),
    wantsChannel: !!q.wantsChannel,
    name: typeof q.name === "string" ? q.name.slice(0, 40) : undefined,
  };
}

const minutes = (sec) => `${Math.max(1, Math.round(sec / 60))} min`;

/**
 * Scores one title. Hard constraints (length, dialogue, kids) exclude; preferences add points with reasons.
 * @returns {{ score: number, reasons: string[], excluded: string | null }}
 */
export function scoreTitle(title, notes, q) {
  const reasons = [];
  let score = 0;
  const len = title.runtimeSec ?? 0;
  if (q.maxSec && len > q.maxSec + 30) return { score: 0, reasons, excluded: `${minutes(len)} is longer than you asked for` };
  if (q.minSec && len < q.minSec - 30) return { score: 0, reasons, excluded: `only ${minutes(len)}` };
  if (q.maxSec || q.minSec) {
    score += 2;
    reasons.push(minutes(len));
  }
  if (q.dialogue) {
    const ok = q.dialogue === "none" ? notes.dialogue === "none" : q.dialogue === "little" ? notes.dialogue !== "lots" : notes.dialogue === "lots";
    if (!ok) return { score: 0, reasons, excluded: notes.dialogue === "lots" ? "has lots of dialogue" : "has dialogue" };
    score += 3;
    reasons.push(notes.dialogue === "none" ? "no dialogue" : notes.dialogue === "little" ? "barely any dialogue" : "dialogue-driven");
  }
  if (q.audience === "all") {
    if (notes.audience !== "all") return { score: 0, reasons, excluded: notes.warnings[0] ?? "not for young kids" };
    score += 2;
    reasons.push("fine for kids");
  }
  for (const m of q.avoidMoods) if (notes.moods.includes(m)) return { score: 0, reasons, excluded: `it's ${m}` };
  for (const m of q.moods) {
    if (notes.moods.includes(m)) {
      score += notes.moods[0] === m ? 4 : 3;
      reasons.push(m);
    }
  }
  const haystack = [...notes.topics, ...title.genres.map((g) => g.toLowerCase()), title.title.toLowerCase(), title.logline.toLowerCase(), notes.synopsis.toLowerCase()].join(" ");
  for (const t of q.topics) {
    const words = TOPIC_WORDS[t] ?? [t];
    if (words.some((w) => haystack.includes(w))) {
      score += notes.topics.includes(t) || title.genres.some((g) => g.toLowerCase().includes(t)) ? 3 : 2;
      reasons.push(t);
    }
  }
  return { score, reasons: [...new Set(reasons)], excluded: null };
}

/** Ranks the library for a query. With no preferences at all, everything matches equally (score 1). */
export function rank(titles, notesById, q) {
  const prefs = q.moods.length + q.topics.length;
  const results = titles
    .filter((t) => notesById[t.id])
    .map((t) => ({ title: t, ...scoreTitle(t, notesById[t.id], q) }))
    .map((r) => (r.excluded ? r : { ...r, score: r.score + (prefs ? 0 : 1) }));
  let matches = results.filter((r) => !r.excluded && r.score > 0).sort((a, b) => b.score - a.score || a.title.runtimeSec - b.title.runtimeSec);
  // A mood asked for is a requirement ("funny" means funny), unless nothing in the library fits it.
  const moodHits = matches.filter((r) => q.moods.some((m) => r.reasons.includes(m)));
  if (q.moods.length && moodHits.length) matches = moodHits;
  const near = results.filter((r) => r.excluded);
  return { matches, near };
}

const TINT_FOR = { funny: "yellow", heartwarming: "green", sad: "blue", tense: "red", scary: "magenta", epic: "cyan", weird: "magenta", action: "red", chill: "green" };

const titleCase = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

/** A channel name from the request: the model's suggestion, "… channel" in the text, or its strongest terms. */
export function nameFor(input, q) {
  if (q.name) return titleCase(q.name).slice(0, 32);
  const m = /(?:an?|the|my)\s+([a-z0-9' -]{3,30}?)\s+channel/i.exec(input);
  if (m) return titleCase(m[1].replace(/^(make|build|create)\s+(me\s+)?/i, "").trim()).slice(0, 32);
  const words = [...q.moods.slice(0, 1), ...q.topics.slice(0, 1)];
  return words.length ? titleCase(`${words.join(" ")} channel`) : "My Mix";
}

/**
 * A playable user channel from ranked matches: the best titles in a pleasant order (shortest first so it
 * starts fast), named after the request and tinted by its mood. Returns null with fewer than one match.
 */
export function buildChannel(input, q, matches, streamFor, nowMs) {
  const picks = matches.slice(0, 6);
  if (!picks.length) return null;
  const items = picks
    .map((m) => ({ ...streamFor(m.title), title: m.title.title, durationSec: m.title.runtimeSec }))
    .filter((it) => it.url)
    .sort((a, b) => a.durationSec - b.durationSec);
  if (!items.length) return null;
  return {
    name: nameFor(input, q),
    tint: TINT_FOR[q.moods[0]] ?? "cyan",
    // Starts now, from the top of the first programme.
    epochMs: Math.floor(nowMs / 1000) * 1000,
    items,
  };
}
