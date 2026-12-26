import { LANGUAGES, requestLanguagePack } from "../../src/lib/livedub/core.js";
import { getSettings, IDLE } from "./settings.js";

const $ = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
const settings = await getSettings();
let state = IDLE;

const builtin = "Translator" in self;
for (const l of LANGUAGES.filter((x) => builtin || !x.builtinOnly)) $("target").append(new Option(`${l.label} · ${l.native}`, l.code));
$("target").value = settings.target;
$("model").value = settings.model;
for (const name of ["mode", "size"]) document.querySelector(`input[name=${name}][value=${settings[name]}]`).checked = true;

const isOn = () => state.tabId === tab?.id && (state.status === "running" || state.status === "loading");
const canRun = /^https?:/.test(tab?.url ?? "https:");

document.addEventListener("change", async (e) => {
  const key = e.target.name || e.target.id;
  await chrome.storage.local.set({ [key]: e.target.value });
  // Language and model are chosen when the engine starts, so restart it with the new choice.
  if (isOn() && (key === "target" || key === "model")) start();
});

const start = () => {
  requestLanguagePack($("target").value);
  return chrome.runtime.sendMessage({ to: "background", type: "start", source: "tab", tabId: tab.id });
};
$("go").addEventListener("click", () => (isOn() ? chrome.runtime.sendMessage({ to: "background", type: "stop" }) : start()));

function render() {
  const mine = state.tabId === tab?.id;
  const status = $("status");
  const text = !canRun
    ? "Not available on this page"
    : !mine || state.status === "idle"
      ? "Off"
      : state.status === "loading"
        ? state.progress > 0.99
          ? "Preparing the model…"
          : `Downloading model, ${Math.round((state.progress ?? 0) * 100)}%`
        : state.status === "running"
          ? "Listening"
          : state.error;
  if (status.textContent !== text) status.textContent = text;
  status.toggleAttribute("data-on", isOn());
  status.toggleAttribute("data-error", mine && state.status === "error");
  $("progress").hidden = !(mine && state.status === "loading");
  $("progress").value = state.progress ?? 0;
  $("go").textContent = isOn() ? "Turn off" : "Turn on for this tab";
  $("go").toggleAttribute("data-on", isOn());
  $("go").disabled = !canRun;
  const st = state.stats;
  $("stats").hidden = !(mine && state.status === "running");
  $("s-model").textContent = `${state.model ?? "–"} · ${state.device === "webgpu" ? "GPU" : "CPU"}`;
  $("s-speed").textContent = st?.procMs ? `${(st.audioSec / (st.procMs / 1000)).toFixed(1)}× real time` : "–";
  $("s-lag").textContent = st?.lagMs ? `${(st.lagMs / 1000).toFixed(1)} s` : "–";
  $("s-tr").textContent = state.translator ?? "None (English)";
}

chrome.storage.onChanged.addListener((c, area) => {
  if (area === "session" && c.state) {
    state = c.state.newValue ?? IDLE;
    render();
  }
});
state = (await chrome.storage.session.get({ state: IDLE })).state;
render();
