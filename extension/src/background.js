/**
 * Service worker: the switchboard. It owns no media and no models (it can be put to sleep any time):
 * it opens the offscreen document that does the work, hands it a capture ticket for the tab, relays
 * captions to that tab and keeps the current state in storage.session for the popup.
 */
import { getSettings, IDLE } from "./settings.js";

const getState = async () => (await chrome.storage.session.get({ state: IDLE })).state;

async function setState(state) {
  await chrome.storage.session.set({ state });
  const on = state.status === "running" || state.status === "loading";
  chrome.action.setBadgeBackgroundColor({ color: "#45b5c4" });
  chrome.action.setBadgeText({ text: on ? (state.status === "loading" ? "…" : "ON") : "" });
  if (state.tabId != null) toTab(state.tabId, { type: "state", state });
}

const toTab = (tabId, message) => chrome.tabs.sendMessage(tabId, message).catch(() => {});

let opening = null;
async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  opening ??= chrome.offscreen
    .createDocument({
      url: "offscreen.html",
      reasons: ["USER_MEDIA", "WORKERS"],
      justification: "Turns the tab's sound into captions with an on-device speech model.",
    })
    .finally(() => (opening = null));
  await opening;
}

/** `source` is "tab" (toolbar or shortcut: Chrome's tab capture) or "page" (the button on the video). */
async function start(tabId, source) {
  const settings = await getSettings();
  const previous = await getState();
  if (previous.tabId != null && previous.tabId !== tabId) toTab(previous.tabId, { type: "state", state: IDLE });
  // Ask for the capture ticket first: it needs the user's click, which expires quickly.
  let streamId = null;
  if (source === "tab") {
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    } catch (err) {
      return setState({ status: "error", tabId, error: `Chrome wouldn't share this tab's sound (${err.message}).` });
    }
  }
  await setState({ status: "loading", tabId, source, progress: 0, target: settings.target, mode: settings.mode });
  await ensureOffscreen();
  await chrome.runtime.sendMessage({ to: "offscreen", type: "start", tabId, source, streamId, settings });
}

async function stop() {
  const { tabId } = await getState();
  await chrome.storage.session.set({ state: IDLE });
  chrome.action.setBadgeText({ text: "" });
  if (tabId != null) toTab(tabId, { type: "state", state: IDLE });
  // Closing the document frees the GPU and the model's memory; the download stays cached.
  if (await chrome.offscreen.hasDocument()) await chrome.offscreen.closeDocument();
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== "background") return;
  (async () => {
    if (msg.type === "start") await start(msg.tabId ?? sender.tab.id, msg.source);
    else if (msg.type === "stop") await stop();
    else if (msg.type === "hello") {
      const state = await getState();
      return { state: state.tabId === sender.tab?.id ? state : IDLE, settings: await getSettings() };
    } else if (msg.type === "engine") {
      // From the offscreen document: progress, stats or a failure.
      const state = await getState();
      if (state.tabId === msg.tabId) await setState({ ...state, ...msg.patch });
    } else if (msg.type === "cues") toTab(msg.tabId, { type: "cues", cues: msg.cues, lang: msg.lang });
  })().then(
    (out) => reply(out ?? { ok: true }),
    (err) => reply({ error: String(err?.message ?? err) }),
  );
  return true;
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "toggle-livedub" || !tab?.id) return;
  const state = await getState();
  if (state.tabId === tab.id && (state.status === "running" || state.status === "loading")) await stop();
  else await start(tab.id, "tab");
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  if ((await getState()).tabId === tabId) await stop();
});

// A new page in the tab: tab capture carries on, but the on-video capture died with the old page.
chrome.tabs.onUpdated.addListener(async (tabId, change) => {
  if (change.status !== "loading" || !change.url) return;
  const state = await getState();
  if (state.tabId === tabId && state.source === "page") await stop();
});
