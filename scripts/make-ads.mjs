#!/usr/bin/env node
/**
 * Renders MyFAST's on-air graphics and house ads, then packages each into the house format.
 *
 *   npm run media:ads              # everything (idents, bumpers, ads, test spot)
 *   npm run media:ads -- ad-charge # just the named clips
 *
 * Graphics are drawn by the same design system as the app (Archivo condensed, IBM Plex Mono, SMPTE bar
 * tints) in headless Chrome, one frame at a time with a deterministic clock, and piped as PNGs into
 * ffmpeg. Promos composite a transparent overlay onto a clip of the CC-BY film, with its credit on screen.
 * Audio is synthesised by ffmpeg (stings and pads) or taken from the film. Output mezzanines go to
 * media/.src/clips/ and are packaged by scripts/package-title.sh into media/<id>/.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { channels } from "../src/content/channels.js";
import { ads, breakInId, breakOutId, identId } from "../src/content/ads.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CLIPS = path.join(ROOT, "media/.src/clips");
const FPS = 24;
const W = 1280;
const H = 720;
const TINTS = { yellow: "#d8c04a", cyan: "#45b5c4", green: "#5fae63", magenta: "#b9508a", red: "#d2553c", blue: "#4f6bd6" };
const BARS = ["#d8c04a", "#45b5c4", "#5fae63", "#b9508a", "#d2553c", "#4f6bd6", "#ece7de"];
const ROOTS = { yellow: 220, cyan: 246.94, green: 196, magenta: 233.08, red: 207.65, blue: 185 };
const CREDITS = {
  "sprite-fright": "Sprite Fright · (CC) Blender Foundation | studio.blender.org · CC BY 4.0",
  "tears-of-steel": "Tears of Steel · (CC) Blender Foundation | mango.blender.org · CC BY 3.0",
  sintel: "Sintel · © copyright Blender Foundation | durian.blender.org · CC BY 3.0",
  charge: "Charge · (CC) Blender Foundation | studio.blender.org · CC BY 4.0",
};

const chordSting = (root, sec) => {
  const f = [1, 1.25, 1.5, 2].map((m) => (root * m).toFixed(2));
  return `aevalsrc='0.12*(${f.map((x) => `sin(2*PI*${x}*t)`).join("+")})*min(1,t*30)*exp(-1.1*t)*min(1,(${sec}-t)*4)':s=48000:d=${sec}`;
};
const pad = (root, sec) => {
  const f = [1, 1.2599, 1.4983, 2.0].map((m) => (root * m).toFixed(2));
  return `aevalsrc='0.06*(${f.map((x, i) => `sin(2*PI*${x}*t+${i})`).join("+")})*(0.8+0.2*sin(2*PI*0.5*t))*min(1,t/1.2)*min(1,(${sec}-t)/1.2)':s=48000:d=${sec}`;
};

/** Every clip: its frames (a scene description for the template), length and audio. */
function specs() {
  const out = [];
  for (const c of channels.filter((ch) => !ch.hidden)) {
    const tint = TINTS[c.tint];
    out.push({ id: identId(c.id), sec: 5, scene: { type: "ident", tint, number: c.number, name: c.name, callSign: c.callSign, tagline: c.tagline }, audio: chordSting(ROOTS[c.tint], 5) });
    if (!c.adPolicy) continue;
    out.push({ id: breakOutId(c.id), sec: 3, scene: { type: "bumper", tint, number: c.number, name: c.name, kicker: "Stay tuned", text: "Back in a moment" }, audio: chordSting(ROOTS[c.tint] * 1.5, 3) });
    out.push({ id: breakInId(c.id), sec: 3, scene: { type: "bumper", tint, number: c.number, name: c.name, kicker: "You're watching", text: c.name }, audio: chordSting(ROOTS[c.tint], 3) });
  }
  for (const ad of ads) {
    const promoted = ad.promotes && channels.find((c) => c.id === ad.promotes.channelId);
    const tint = promoted ? TINTS[promoted.tint] : "#ff4d2e";
    const scene = { type: ad.kind, tint, advertiser: ad.advertiser, headline: ad.headline, line: ad.line, cta: ad.cta, number: promoted?.number, name: promoted?.name, credit: ad.source ? CREDITS[ad.source.titleId] : null };
    out.push({ id: ad.id, sec: 15, scene, source: ad.source, audio: ad.source ? null : pad(196, 15) });
  }
  out.push({ id: "test-ad", sec: 8, bars: true, audio: "sine=frequency=1000:sample_rate=48000:duration=8" });
  return out;
}

const TEMPLATE = `<!doctype html><html><head><meta charset="utf-8">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=IBM+Plex+Mono:wght@400;500&display=block" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:transparent;color:#ece7de}
body.solid{background:#0c0d0f}
.d{font-family:Archivo;font-stretch:66%;font-weight:800;text-transform:uppercase;line-height:.86;letter-spacing:-.01em}
.m{font-family:'IBM Plex Mono';font-weight:500;text-transform:uppercase;letter-spacing:.14em;font-size:15px}
.abs{position:absolute}
[data-a]{will-change:transform,opacity}
.bars{position:absolute;inset:0;display:flex}
.bars i{flex:1;transform-origin:bottom}
.grain{position:absolute;inset:0;background:radial-gradient(120% 90% at 30% 20%,transparent 40%,rgba(0,0,0,.55))}
.chip{display:inline-flex;align-items:center;gap:10px;padding:8px 14px;border:1px solid rgba(236,231,222,.28);background:rgba(12,13,15,.6)}
.dot{width:9px;height:9px;border-radius:50%}
</style></head><body><div id="root"></div>
<script>
const ease=(p)=>1-Math.pow(1-p,3);
const clamp=(x)=>Math.min(1,Math.max(0,x));
function scene(s){
  const r=document.getElementById('root');
  const solid=s.type!=='promo';
  document.body.className=solid?'solid':'';
  const T=s.tint;
  if(s.type==='ident') r.innerHTML=\`
    <div class="bars" data-a="bars">\${${JSON.stringify(BARS)}.map(c=>'<i style="background:'+c+'"></i>').join('')}</div>
    <div class="abs" data-a="wipe" style="inset:0;background:#0c0d0f;transform-origin:left"></div>
    <div class="abs" data-a="band" style="left:0;right:0;top:0;bottom:0;background:\${T};transform-origin:left;clip-path:inset(0 0 0 0)"></div>
    <div class="abs" style="left:96px;top:150px;color:#0c0d0f">
      <div class="m" data-a="k" style="color:#0c0d0f;opacity:.8">MyFAST · Channel \${s.number}</div>
      <div class="d" data-a="num" style="font-size:300px;margin-top:6px">\${s.number}</div>
      <div class="d" data-a="name" style="font-size:96px;margin-top:10px">\${s.name}</div>
      <div class="m" data-a="tag" style="margin-top:26px;color:#0c0d0f;text-transform:none;letter-spacing:.04em;font-size:20px">\${s.tagline}</div>
    </div>
    <div class="abs m" data-a="cs" style="right:72px;bottom:56px;color:#0c0d0f;font-size:22px">\${s.callSign}</div>\`;
  if(s.type==='bumper') r.innerHTML=\`
    <div class="abs" data-a="band" style="left:0;right:0;top:0;bottom:0;background:\${T};transform-origin:left"></div>
    <div class="grain"></div>
    <div class="abs" style="left:96px;bottom:120px;color:#0c0d0f">
      <div class="m" data-a="k" style="color:#0c0d0f">\${s.kicker}</div>
      <div class="d" data-a="text" style="font-size:150px;margin-top:14px">\${s.text}</div>
    </div>
    <div class="abs d" data-a="num" style="right:80px;top:70px;font-size:120px;color:#0c0d0f;opacity:.9">\${s.number}</div>\`;
  if(s.type==='psa') r.innerHTML=\`
    <div class="bars" data-a="bars" style="opacity:.16;right:-700px">\${${JSON.stringify(BARS)}.map(c=>'<i style="background:'+c+'"></i>').join('')}</div>
    <div class="grain"></div>
    <div class="abs" style="left:96px;top:118px;right:96px">
      <div class="chip m" data-a="k"><span class="dot" style="background:\${T}"></span>\${s.advertiser}</div>
      <div class="d" data-a="h1" style="font-size:150px;margin-top:34px;max-width:1000px">\${s.headline}</div>
      <div data-a="line" style="font-family:Archivo;font-size:30px;margin-top:30px;max-width:780px;color:#b9b4ab;line-height:1.3">\${s.line}</div>
    </div>
    <div class="abs" data-a="cta" style="left:96px;bottom:84px;display:flex;align-items:center;gap:18px">
      <span class="m" style="background:\${T};color:#0c0d0f;padding:14px 22px;font-size:18px">\${s.cta} →</span>
      <span class="m" style="color:#8a867e">myfast</span>
    </div>\`;
  if(s.type==='promo') r.innerHTML=\`
    <div class="abs" style="left:0;right:0;bottom:0;height:340px;background:linear-gradient(transparent,rgba(12,13,15,.92))"></div>
    <div class="abs" style="left:80px;bottom:96px">
      <div class="chip m" data-a="k"><span class="dot" style="background:\${T}"></span>\${s.advertiser} · \${s.number}</div>
      <div class="d" data-a="h1" style="font-size:132px;margin-top:20px">\${s.headline}</div>
      <div data-a="line" style="font-family:Archivo;font-size:28px;margin-top:16px;color:#ece7de">\${s.line}</div>
    </div>
    <div class="abs m" data-a="credit" style="left:80px;bottom:40px;font-size:12px;letter-spacing:.06em;text-transform:none;color:#b9b4ab">\${s.credit}</div>
    <div class="abs" data-a="end" style="inset:0;background:\${T};display:flex;flex-direction:column;justify-content:center;padding:0 96px;color:#0c0d0f">
      <div class="m" style="color:#0c0d0f">\${s.headline} · Tune in</div>
      <div class="d" style="font-size:240px;margin-top:10px">\${s.number}</div>
      <div class="d" style="font-size:90px">\${s.name}</div>
    </div>\`;
  window.__s=s;
}
/* Every animated element: f(t) -> [opacity, transform]. Deterministic: the frame is a pure function of t. */
const A={
  ident:{bars:t=>[1,'scaleY('+(0.15+0.85*ease(clamp(t/0.45)))+')'],wipe:t=>[1,'scaleX('+ease(clamp((t-0.55)/0.35))+')'],
    band:t=>[1,'scaleX('+ease(clamp((t-0.8)/0.45))+')'],k:t=>fade(t,1.2),num:t=>rise(t,1.25,60),name:t=>rise(t,1.45,40),tag:t=>fade(t,1.8),cs:t=>fade(t,1.9),
    __out:4.55},
  bumper:{band:t=>[1,'scaleX('+ease(clamp(t/0.4))+')'],k:t=>fade(t,0.35),text:t=>rise(t,0.45,50),num:t=>fade(t,0.6),__out:2.6},
  psa:{bars:t=>[0.16,'translateX('+(-40*t)+'px)'],k:t=>fade(t,0.3),h1:t=>rise(t,0.5,70),line:t=>fade(t,1.2),cta:t=>rise(t,1.8,30),__out:14.4},
  promo:{k:t=>fade(t,0.6),h1:t=>rise(t,0.8,60),line:t=>fade(t,1.4),credit:t=>fade(t,0.6),end:t=>[ease(clamp((t-11.6)/0.5)),'none'],__out:99},
};
function fade(t,at){return[ease(clamp((t-at)/0.45)),'none']}
function rise(t,at,d){const p=ease(clamp((t-at)/0.6));return[p,'translateY('+((1-p)*d)+'px)']}
window.frame=(t)=>{
  const a=A[window.__s.type];
  for(const el of document.querySelectorAll('[data-a]')){
    const f=a[el.dataset.a]; if(!f) continue;
    const [o,tr]=f(t); el.style.opacity=o; el.style.transform=tr;
  }
  const out=clamp((t-a.__out)/0.4);
  document.getElementById('root').style.opacity=window.__s.type==='promo'?1:1-out;
};
</script></body></html>`;

function run(cmd, args, input) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: [input ? "pipe" : "ignore", "inherit", "inherit"] });
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
    if (input) input(p.stdin);
  });
}

async function renderClip(page, spec) {
  const out = path.join(CLIPS, `${spec.id}.mp4`);
  const frames = spec.sec * FPS;
  const venc = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS)];
  const aenc = ["-c:a", "aac", "-b:a", "192k", "-ac", "2", "-ar", "48000"];
  if (spec.bars) {
    return run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `smptehdbars=s=${W}x${H}:r=${FPS}:d=${spec.sec}`, "-f", "lavfi", "-i", spec.audio, ...venc, ...aenc, "-shortest", out]);
  }
  await page.evaluate((s) => window.scene(s), spec.scene);
  await page.evaluate(() => document.fonts.ready);
  const pipeFrames = async (stdin) => {
    for (let i = 0; i < frames; i++) {
      await page.evaluate((t) => window.frame(t), i / FPS);
      const png = await page.screenshot({ type: "png", omitBackground: spec.scene.type === "promo" });
      if (!stdin.write(png)) await new Promise((r) => stdin.once("drain", r));
    }
    stdin.end();
  };
  const gfx = ["-f", "image2pipe", "-framerate", String(FPS), "-i", "-"];
  if (spec.source) {
    const film = path.join(ROOT, "media/.src", `${spec.source.titleId}.mp4`);
    const filter =
      `[0:v]fps=${FPS},scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[bg];` +
      `[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v];` +
      `[0:a]afade=t=in:d=0.4,afade=t=out:st=${spec.sec - 1.2}:d=1.2,aresample=48000[a]`;
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(spec.source.fromSec), "-t", String(spec.sec), "-i", film, ...gfx, "-filter_complex", filter, "-map", "[v]", "-map", "[a]", "-t", String(spec.sec), ...venc, ...aenc, out], pipeFrames);
  } else {
    await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...gfx, "-f", "lavfi", "-i", spec.audio, "-map", "0:v", "-map", "1:a", "-t", String(spec.sec), ...venc, ...aenc, out], pipeFrames);
  }
}

const only = new Set(process.argv.slice(2));
const todo = specs().filter((s) => !only.size || only.has(s.id));
mkdirSync(CLIPS, { recursive: true });
for (const s of todo) if (s.source && !existsSync(path.join(ROOT, "media/.src", `${s.source.titleId}.mp4`))) throw new Error(`missing source film media/.src/${s.source.titleId}.mp4`);

const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.setContent(TEMPLATE, { waitUntil: "networkidle" });
for (const spec of todo) {
  const t0 = Date.now();
  await renderClip(page, spec);
  console.log(`[${spec.id}] rendered ${spec.sec}s in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
await browser.close();

for (const spec of todo) {
  const r = spawnSync("bash", [path.join(ROOT, "scripts/package-title.sh"), path.join(CLIPS, `${spec.id}.mp4`), spec.id], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`packaging ${spec.id} failed`);
}
console.log(`done: ${todo.length} clips. Next: npm run media:index`);
