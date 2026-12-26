/**
 * On the page: finds the main video, offers a small LiveDub button on hover, and draws captions over the
 * picture. Everything lives in a closed-off shadow root shown as a popover, so page styles can't reach it
 * and it stays on top even when the video is full screen. Captions are set as text, never as HTML.
 */
import { requestLanguagePack, speechRate } from "../../src/lib/livedub/core.js";
import { encodePcm, listen } from "./listen.js";
import css from "./content.css";

const MIN_W = 240;
const MIN_H = 130;
let video = null;
let ui = null;
let state = { status: "idle" };
let settings = null;
let unlisten = null;
let hoverUntil = 0;
const queue = [];
let current = null;

const send = (to, message) => chrome.runtime.sendMessage({ to, ...message }).catch(() => null);
const active = () => state.status === "loading" || state.status === "running";

function findVideo() {
  let best = null;
  let bestScore = 0;
  for (const v of document.querySelectorAll("video")) {
    const r = v.getBoundingClientRect();
    if (r.width < MIN_W || r.height < MIN_H) continue;
    const visible = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    const score = visible * (v.paused ? 1 : 4) + 1;
    if (score > bestScore) [best, bestScore] = [v, score];
  }
  return best;
}

function build() {
  const host = document.createElement("div");
  host.popover = "manual";
  host.setAttribute("style", "all:initial;position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none");
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = css;
  const box = document.createElement("div");
  box.className = "box";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  const caption = document.createElement("p");
  caption.className = "caption";
  const note = document.createElement("p");
  note.className = "note";
  note.setAttribute("role", "status");
  box.append(button, note, caption);
  root.append(style, box);
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    if (active()) send("background", { type: "stop" });
    else startFromPage();
  });
  document.documentElement.append(host);
  host.showPopover();
  ui = { host, box, button, caption, note };
}

let noteTimer = 0;
function say(text, ms = 7000) {
  if (!ui) return;
  ui.note.textContent = text;
  clearTimeout(noteTimer);
  if (text && ms) noteTimer = setTimeout(() => (ui.note.textContent = ""), ms);
}

/**
 * Listens to the element's own sound. Seeking, looping or changing source ends the captured track and may
 * start another, so this keeps following whichever one is live. Returns false if there's nothing to read.
 */
function capture(v) {
  unlisten?.();
  unlisten = null;
  let stop = null;
  let track = null;
  const onWindow = ({ audio, startMs }) => send("offscreen", { type: "pcm", pcm: encodePcm(audio), startMs });
  const attach = () => {
    if (track?.readyState === "live") return true;
    try {
      track = v.captureStream().getAudioTracks().find((t) => t.readyState === "live") ?? null;
    } catch {
      track = null; // Cross-site media without CORS.
    }
    stop?.();
    stop = track ? listen(track, onWindow) : null;
    return !!track;
  };
  if (!attach()) return false;
  const timer = setInterval(() => v.isConnected && !v.paused && attach(), 700);
  unlisten = () => {
    clearInterval(timer);
    stop?.();
  };
  return true;
}

/** The on-video button: capture this element's own sound. Protected or cross-site media refuses. */
async function startFromPage() {
  if (video.mediaKeys) return say("This video is copy-protected (DRM), so its sound can't be read. That's by design.");
  if (!capture(video)) return say("This site doesn't let the page read its sound. Click the LiveDub icon in the toolbar instead (or press Alt+Shift+L).", 10_000);
  requestLanguagePack(settings.target);
  const out = await send("background", { type: "start", source: "page" });
  if (out?.error) say(out.error);
}

function onState(next) {
  const was = state;
  state = next;
  if (state.status === "error") say(state.error);
  else if (state.status === "loading") say(state.progress > 0.99 ? "Preparing the model on your device…" : `Getting the speech model, first time only… ${Math.round((state.progress ?? 0) * 100)}%`, 0);
  else if (state.status === "running" && was.status !== "running") say("LiveDub is listening. Captions follow a few seconds behind.", 4000);
  if (!active()) {
    unlisten?.();
    unlisten = null;
    queue.length = 0;
    show(null);
    speechSynthesis.cancel();
    if (state.status === "idle") say("");
  }
  layout();
}

const pageDuck = { from: null };
function duck(on) {
  if (state.source === "tab") return send("offscreen", { type: "duck", on });
  if (!video) return;
  if (on && pageDuck.from == null) {
    pageDuck.from = video.volume;
    video.volume *= 0.22;
  } else if (!on && pageDuck.from != null) {
    video.volume = pageDuck.from;
    pageDuck.from = null;
  }
}

function show(cue) {
  clearTimeout(current?.timer);
  current = cue;
  if (!ui) return;
  ui.caption.textContent = cue?.text ?? "";
  if (cue) ui.caption.lang = cue.lang;
}

/** One line at a time, each long enough to read, quicker when more are waiting. */
function next() {
  const cue = queue.shift();
  if (!cue) return show(null);
  const reading = 700 + cue.text.length * 55;
  const ms = Math.min(6000, Math.max(1100, queue.length ? Math.min(cue.ms, reading) : Math.max(cue.ms, reading)));
  show(cue);
  if (settings?.mode === "dub") speak(cue);
  current.timer = setTimeout(next, ms);
}

function speak(cue) {
  const u = new SpeechSynthesisUtterance(cue.text);
  u.lang = cue.lang;
  u.voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(cue.lang)) ?? null;
  u.rate = speechRate(cue.text, cue.ms);
  u.onstart = () => duck(true);
  u.onend = u.onerror = () => setTimeout(() => speechSynthesis.speaking || duck(false), 150);
  speechSynthesis.speak(u);
}

function layout() {
  if (!ui) return;
  const r = video?.isConnected ? video.getBoundingClientRect() : null;
  const visible = r && r.width >= MIN_W && r.height >= MIN_H && r.bottom > 0 && r.top < innerHeight;
  ui.box.hidden = !visible;
  if (!visible) return;
  Object.assign(ui.box.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  ui.box.dataset.size = settings?.size ?? "m";
  ui.box.dataset.on = active() ? "1" : "";
  ui.box.dataset.hover = performance.now() < hoverUntil || ui.button.matches(":focus-visible") ? "1" : "";
  const label = active() ? "LiveDub is on. Turn it off" : "Turn on LiveDub subtitles";
  if (ui.button.ariaLabel !== label) {
    ui.button.ariaLabel = label;
    ui.button.innerHTML = '<b>CC</b><span></span>';
    ui.button.lastChild.textContent = active() ? "LiveDub on" : "LiveDub";
  }
}

let raf = 0;
function follow() {
  layout();
  // Track the video closely only while captions are on; otherwise the slow scan is enough.
  raf = active() && !document.hidden ? requestAnimationFrame(follow) : 0;
}

function scan() {
  if (document.hidden) return;
  const v = findVideo();
  if (v !== video) video = v;
  if (video && !ui) build();
  if (ui && !raf) follow();
}

addEventListener("pointermove", (e) => {
  const r = video?.getBoundingClientRect();
  if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
    const hidden = performance.now() >= hoverUntil;
    hoverUntil = performance.now() + 2200;
    if (hidden) layout();
    clearTimeout(ui?.hoverTimer);
    if (ui) ui.hoverTimer = setTimeout(layout, 2300);
  }
}, { passive: true, capture: true });
addEventListener("scroll", () => layout(), { passive: true, capture: true });
addEventListener("resize", () => layout(), { passive: true });
// Full screen puts the video in the top layer: show ours again so it sits above.
document.addEventListener("fullscreenchange", () => {
  if (!ui) return;
  ui.host.hidePopover();
  ui.host.showPopover();
  setTimeout(layout, 60);
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.to) return;
  if (msg.type === "state") {
    onState(msg.state);
    scan();
  } else if (msg.type === "cues" && video && !video.paused) {
    queue.push(...msg.cues.map((c) => ({ ...c, lang: msg.lang })));
    while (queue.length > 4) queue.shift();
    if (!current) next();
  }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !settings) return;
  for (const [k, { newValue }] of Object.entries(changes)) settings[k] = newValue;
  layout();
});

send("background", { type: "hello" }).then((r) => {
  if (!r?.settings) return;
  settings = r.settings;
  onState(r.state);
  scan();
  setInterval(scan, 1500);
});
