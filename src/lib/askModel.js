/**
 * Optional on-device understanding of a request with Chrome's built-in Prompt API (Gemini Nano).
 * Used only when the model is already on the device (we never trigger the multi-GB download for a
 * search box), with a JSON schema so the answer is a query, not prose. Anything else falls back to
 * the deterministic parser, and the two are merged so neither can drop a constraint the other found.
 */
import { cleanQuery, parseQuery } from "./ask.js";
import { MOODS } from "../content/titleNotes.js";

const SCHEMA = {
  type: "object",
  properties: {
    maxSec: { type: "number" },
    minSec: { type: "number" },
    moods: { type: "array", items: { type: "string", enum: MOODS } },
    avoidMoods: { type: "array", items: { type: "string", enum: MOODS } },
    dialogue: { type: "string", enum: ["none", "little", "lots"] },
    audience: { type: "string", enum: ["all", "older-kids", "teens"] },
    topics: { type: "array", items: { type: "string" } },
    wantsChannel: { type: "boolean" },
    name: { type: "string" },
  },
  required: ["moods", "topics", "wantsChannel"],
};

const SYSTEM = `You turn a TV viewer's request into a search query for a small library of short open-licence films.
Lengths are in seconds ("short" means under 480). "dialogue": "none" if they want no talking.
"audience": "all" if it's for kids or family. "topics": concrete subjects (e.g. "robots", "dragon", "space").
"wantsChannel": true if they ask to make or build a channel or marathon; then "name" is a short, catchy channel name.`;

export const hasPromptApi = () => typeof globalThis.LanguageModel !== "undefined";

export async function modelQuery(input, { timeoutMs = 6000 } = {}) {
  if (!hasPromptApi()) return null;
  try {
    if ((await globalThis.LanguageModel.availability()) !== "available") return null;
    const session = await globalThis.LanguageModel.create({ initialPrompts: [{ role: "system", content: SYSTEM }] });
    const timer = new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), timeoutMs));
    const out = await Promise.race([session.prompt(input, { responseConstraint: SCHEMA }), timer]);
    session.destroy?.();
    return cleanQuery(JSON.parse(out));
  } catch {
    return null;
  }
}

/** Parser first (instant), model second (if present); hard constraints from either side are kept. */
export function mergeQueries(parsed, model) {
  if (!model) return { ...parsed, source: "parser" };
  const union = (a, b) => [...new Set([...(a ?? []), ...(b ?? [])])];
  return {
    maxSec: model.maxSec ?? parsed.maxSec,
    minSec: model.minSec ?? parsed.minSec,
    moods: union(model.moods, parsed.moods),
    avoidMoods: union(model.avoidMoods, parsed.avoidMoods),
    dialogue: model.dialogue ?? parsed.dialogue,
    audience: model.audience ?? parsed.audience,
    topics: union(model.topics, parsed.topics),
    wantsChannel: model.wantsChannel || parsed.wantsChannel,
    name: model.name,
    source: "model",
  };
}

export async function understand(input) {
  const parsed = parseQuery(input);
  return mergeQueries(parsed, await modelQuery(input));
}
