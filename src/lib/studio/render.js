/**
 * Draws one output frame of a Studio project onto a 2D canvas. The live preview and the export worker
 * call the same function, so the file matches the preview. Sizes are in units of the frame's short side
 * (720 = 1), so a design holds up in wide, tall and square.
 */
import { encode } from "uqr";
import { cueAt, focusAt, overlaysAt, TINT_HEX } from "./project.js";

const INK = "#ece7de";
const BG = "#0c0d0f";
const BARS = ["#d8c04a", "#45b5c4", "#5fae63", "#b9508a", "#d2553c", "#4f6bd6"];
const FAMILIES = { display: '"MyFAST Display", "Arial Narrow", sans-serif', serif: 'Georgia, "Noto Serif", serif', mono: '"Cascadia Code", Consolas, Menlo, monospace' };

const ease = (p) => 1 - (1 - Math.min(1, Math.max(0, p))) ** 3;
const sizeOf = (img) => [img.videoWidth || img.displayWidth || img.width, img.videoHeight || img.displayHeight || img.height];
const readable = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 120 ? BG : INK;
};

function font(ctx, px, { weight = 700, family = "display", condensed = true } = {}) {
  ctx.font = `${weight} ${Math.round(px)}px ${FAMILIES[family] ?? FAMILIES.display}`;
  if ("fontStretch" in ctx) ctx.fontStretch = condensed && family === "display" ? "condensed" : "normal";
}

/** Wraps text to a width; the last allowed line gets an ellipsis if words are left over. */
function wrap(ctx, text, width, maxLines) {
  const lines = [];
  let line = "";
  for (const word of String(text).trim().split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  let last = lines[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
  return [...lines.slice(0, maxLines - 1), `${last.trimEnd()}…`];
}

/** The largest size (down to `min`) at which `text` fits the width within `maxLines`. */
function fitText(ctx, text, width, { max, min, maxLines, ...style }) {
  for (let px = max; ; px *= 0.92) {
    font(ctx, px, style);
    const lines = wrap(ctx, text, width, 99);
    if ((lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= width)) || px <= min) return { px, lines: wrap(ctx, text, width, maxLines) };
  }
}

function lines(ctx, list, x, y, leading) {
  list.forEach((l, i) => ctx.fillText(l, x, y + i * leading));
  return y + list.length * leading;
}

function roundRect(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawInto(ctx, img, x, y, w, h, mode, focus = 0.5) {
  const [iw, ih] = sizeOf(img);
  if (!iw || !ih) return;
  const scale = mode === "cover" ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const dx = mode === "cover" ? Math.min(0, Math.max(w - dw, w / 2 - dw * focus)) : (w - dw) / 2;
  ctx.drawImage(img, x + dx, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

/** The picture in the output shape: cropped to the action, or whole over a blurred copy of itself. */
function drawPicture(ctx, W, H, img, { fit, focus, scratch }) {
  const [iw, ih] = sizeOf(img);
  if (!iw) return;
  const same = Math.abs(iw / ih - W / H) < 0.02;
  if (fit === "crop" || same) return drawInto(ctx, img, 0, 0, W, H, "cover", focus);
  if (fit === "blur" && scratch) {
    // Shrinking to a thumbnail and back is a cheap, wide blur (ctx.filter is slow without a GPU).
    const small = scratch.getContext("2d");
    drawInto(small, img, 0, 0, scratch.width, scratch.height, "cover");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(scratch, -W * 0.06, -H * 0.06, W * 1.12, H * 1.12);
    ctx.fillStyle = "rgb(12 13 15 / 0.45)";
    ctx.fillRect(0, 0, W, H);
  }
  drawInto(ctx, img, 0, 0, W, H, "contain");
}

const qrCache = new Map();
function drawQr(ctx, url, x, y, size) {
  let qr = qrCache.get(url);
  if (!qr) {
    try {
      qr = encode(url, { ecc: "M", border: 0 });
    } catch {
      return;
    }
    if (qrCache.size > 20) qrCache.clear();
    qrCache.set(url, qr);
  }
  const pad = size * 0.09;
  roundRect(ctx, x, y, size, size, size * 0.06, "#fff");
  const cell = (size - pad * 2) / qr.size;
  ctx.fillStyle = "#000";
  for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.data[r][c]) ctx.fillRect(x + pad + c * cell, y + pad + r * cell, cell + 0.4, cell + 0.4);
}

function drawOverlay(ctx, W, H, u, o, s, { brand, images }) {
  const tint = TINT_HEX[brand.tint] ?? TINT_HEX.cyan;
  const enter = ease((s - o.at) / 0.45);
  const leave = ease((o.at + o.durationSec - s) / 0.3);
  const p = Math.min(enter, leave);
  const m = 40 * u;
  const family = brand.font;
  ctx.save();
  ctx.globalAlpha = p;
  ctx.textBaseline = "alphabetic";
  if (o.type === "lower") {
    ctx.translate(-(1 - enter) * 60 * u, 0);
    const maxW = Math.min(W - m * 2, 620 * u);
    const pad = 18 * u;
    const a = fitText(ctx, o.title || " ", maxW - pad * 2 - 8 * u, { max: 44 * u, min: 26 * u, maxLines: 1, family });
    const wA = ctx.measureText(a.lines[0]).width;
    font(ctx, 24 * u, { weight: 500, family, condensed: false });
    const b = o.text ? wrap(ctx, o.text, maxW - pad * 2 - 8 * u, 2) : [];
    const w = Math.max(wA, ...b.map((l) => ctx.measureText(l).width)) + pad * 2 + 8 * u;
    const h = pad * 1.7 + a.px + b.length * 31 * u;
    const y = H - m - h - H * 0.09;
    roundRect(ctx, m, y, w, h, 8 * u, "rgb(12 13 15 / 0.82)");
    roundRect(ctx, m, y, 8 * u, h, [8 * u, 0, 0, 8 * u], tint);
    ctx.fillStyle = "#b9b4ab";
    lines(ctx, b, m + pad + 8 * u, y + pad + a.px + 27 * u, 31 * u);
    font(ctx, a.px, { family });
    ctx.fillStyle = INK;
    ctx.fillText(a.lines[0], m + pad + 8 * u, y + pad * 0.8 + a.px * 0.86);
  } else if (o.type === "cta") {
    ctx.translate(0, (1 - enter) * 40 * u);
    const maxW = W - m * 2;
    const t = fitText(ctx, o.title || " ", maxW - 64 * u, { max: 46 * u, min: 26 * u, maxLines: 2, family });
    const w = Math.max(...t.lines.map((l) => ctx.measureText(l).width)) + 64 * u;
    const h = t.lines.length * t.px * 1.05 + 34 * u;
    const y = m * 1.2 + (H > W ? H * 0.06 : 0);
    roundRect(ctx, (W - w) / 2, y, w, h, Math.min(h / 2, 40 * u), tint);
    ctx.fillStyle = readable(tint);
    ctx.textAlign = "center";
    lines(ctx, t.lines, W / 2, y + 17 * u + t.px * 0.86, t.px * 1.05);
  } else if (o.type === "qr") {
    const size = 190 * u;
    const pad = 16 * u;
    const textW = 200 * u;
    const hasText = !!o.title;
    const w = size + pad * 2 + (hasText ? textW + pad : 0);
    const h = size + pad * 2;
    const x = W - m - w + (1 - enter) * 60 * u;
    const y = H > W ? m * 2.4 : H - m - h;
    roundRect(ctx, x, y, w, h, 12 * u, "rgb(12 13 15 / 0.86)");
    drawQr(ctx, o.url || "https://example.com", x + w - pad - size, y + pad, size);
    if (hasText) {
      const t = fitText(ctx, o.title, textW, { max: 34 * u, min: 18 * u, maxLines: 4, family });
      ctx.fillStyle = INK;
      const top = y + (h - t.lines.length * t.px * 1.08) / 2 + t.px * 0.82;
      lines(ctx, t.lines, x + pad, top, t.px * 1.08);
    }
  } else if (o.type === "product") {
    const img = images.get(o.imageId);
    const w = Math.min(W - m * 2, 430 * u);
    const h = 150 * u;
    const x = m - (1 - enter) * 60 * u;
    const y = H > W ? H * 0.62 : H - m - h;
    roundRect(ctx, x, y, w, h, 12 * u, "rgb(12 13 15 / 0.88)");
    let tx = x + 20 * u;
    if (img) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(x + 12 * u, y + 12 * u, h - 24 * u, h - 24 * u, 8 * u);
      ctx.clip();
      drawInto(ctx, img, x + 12 * u, y + 12 * u, h - 24 * u, h - 24 * u, "cover");
      ctx.restore();
      tx = x + h + 4 * u;
    }
    const room = x + w - tx - 16 * u;
    const t = fitText(ctx, o.title || " ", room, { max: 32 * u, min: 20 * u, maxLines: 2, family });
    ctx.fillStyle = INK;
    const next = lines(ctx, t.lines, tx, y + 20 * u + t.px * 0.86, t.px * 1.05);
    if (o.text) {
      const price = fitText(ctx, o.text, room, { max: 38 * u, min: 20 * u, maxLines: 1, family });
      ctx.fillStyle = tint;
      ctx.fillText(price.lines[0], tx, next + price.px * 0.55);
    }
  }
  ctx.restore();
}

/** `raised`: a message is using the bottom of the frame, so the caption moves to the top. */
function drawCaption(ctx, W, H, u, cue, raised) {
  font(ctx, 34 * u, { weight: 600, condensed: false });
  const list = wrap(ctx, cue.text, W * 0.84, 3);
  const lead = 45 * u;
  const y = raised ? (H > W ? H * 0.16 : 118 * u) : H - (H > W ? H * 0.2 : 64 * u) - (list.length - 1) * lead;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  list.forEach((l, i) => {
    const w = ctx.measureText(l).width + 28 * u;
    roundRect(ctx, (W - w) / 2, y + i * lead - 35 * u, w, 47 * u, 6 * u, "rgb(0 0 0 / 0.74)");
  });
  ctx.fillStyle = "#fff";
  lines(ctx, list, W / 2, y, lead);
  ctx.textAlign = "left";
}

function drawSponsored(ctx, W, u) {
  font(ctx, 20 * u, { weight: 650, condensed: false });
  const w = ctx.measureText("Sponsored").width + 24 * u;
  roundRect(ctx, W - w - 20 * u, 20 * u, w, 34 * u, 5 * u, "rgb(12 13 15 / 0.8)");
  ctx.fillStyle = INK;
  ctx.textBaseline = "middle";
  ctx.fillText("Sponsored", W - w - 8 * u, 38 * u);
  ctx.textBaseline = "alphabetic";
}

/** A full-screen ad card from a few words and an optional picture, in one of three designs. */
export function drawAdCard(ctx, W, H, card, into, { brand, images }) {
  const u = Math.min(W, H) / 720;
  const tint = TINT_HEX[card.tint] ?? TINT_HEX[brand.tint] ?? TINT_HEX.cyan;
  const on = readable(tint);
  const img = images.get(card.imageId);
  const family = brand.font;
  const tall = H > W;
  const m = 64 * u;
  const slide = (delay) => (1 - ease((into - delay) / 0.55)) * 60 * u;
  const alpha = (delay) => ease((into - delay) / 0.45);
  ctx.save();
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  let box;
  let fg = INK;
  let soft = "#b9b4ab";
  if (card.template === "poster") {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    if (img) {
      // A slow push-in keeps a still picture alive.
      const z = 1.02 + 0.05 * Math.min(1, into / Math.max(1, card.durationSec));
      drawInto(ctx, img, (W - W * z) / 2, (H - H * z) / 2, W * z, H * z, "cover");
    } else {
      ctx.fillStyle = tint;
      ctx.fillRect(0, 0, W, H * 0.45);
    }
    const g = ctx.createLinearGradient(0, H * 0.3, 0, H);
    g.addColorStop(0, "rgb(12 13 15 / 0)");
    g.addColorStop(0.65, "rgb(12 13 15 / 0.88)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    box = { x: m, w: W - m * 2, bottom: H - m };
  } else if (card.template === "split") {
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, W, H);
    const open = ease(into / 0.6);
    const part = img ? (tall ? H * 0.48 : W * 0.46) : 0;
    if (img) {
      if (tall) drawInto(ctx, img, 0, 0, W, part * open, "cover");
      else drawInto(ctx, img, W - part * open, 0, part * open, H, "cover");
    }
    fg = on;
    soft = on;
    box = tall ? { x: m, w: W - m * 2, bottom: H - m } : { x: m, w: W - part - m * 1.8, middle: H / 2 };
  } else {
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    const bw = W / BARS.length;
    BARS.forEach((c, i) => {
      const h = 20 * u + H * 0.1 * ease((into - i * 0.05) / 0.5);
      ctx.fillStyle = c;
      ctx.fillRect(i * bw, H - h, bw + 1, h);
    });
    if (img) {
      const s = Math.min(W, H) * (tall ? 0.46 : 0.42);
      drawInto(ctx, img, W - m - s, tall ? m * 1.6 : (H * 0.88 - s) / 2, s, s, "contain");
    }
    box = { x: m, w: img && !tall ? W * 0.5 - m : W - m * 2, middle: tall && img ? H * 0.62 : H * 0.44 };
  }

  const head = fitText(ctx, card.headline || "Your headline", box.w, { max: (tall ? 118 : 112) * u, min: 40 * u, maxLines: 3, weight: 800, family });
  const headLead = head.px * 0.98;
  font(ctx, 30 * u, { weight: 500, family, condensed: false });
  const body = card.line ? wrap(ctx, card.line, box.w, 3) : [];
  const ctaH = card.cta ? 66 * u : 0;
  const total = head.lines.length * headLead + (body.length ? body.length * 40 * u + 18 * u : 0) + (ctaH ? ctaH + 26 * u : 0);
  let y = box.bottom != null ? box.bottom - total : box.middle - total / 2;

  ctx.globalAlpha = alpha(0.12);
  font(ctx, head.px, { weight: 800, family });
  ctx.fillStyle = fg;
  y = lines(ctx, head.lines, box.x, y + head.px * 0.82 + slide(0.12), headLead) - slide(0.12) - head.px * 0.82;
  if (body.length) {
    ctx.globalAlpha = alpha(0.35) * (soft === on ? 0.86 : 1);
    font(ctx, 30 * u, { weight: 500, family, condensed: false });
    ctx.fillStyle = soft;
    y = lines(ctx, body, box.x, y + 18 * u + 28 * u, 40 * u) - 28 * u;
  }
  if (card.cta) {
    ctx.globalAlpha = alpha(0.55);
    const c = fitText(ctx, card.cta, box.w - 56 * u, { max: 30 * u, min: 18 * u, maxLines: 1, weight: 700, family, condensed: false });
    const w = ctx.measureText(c.lines[0]).width + 56 * u;
    const fill = soft === on ? on : tint;
    roundRect(ctx, box.x, y + 26 * u + slide(0.55) * 0.5, w, ctaH, ctaH / 2, fill);
    ctx.fillStyle = readable(fill);
    ctx.textBaseline = "middle";
    ctx.fillText(c.lines[0], box.x + 28 * u, y + 26 * u + slide(0.55) * 0.5 + ctaH / 2 + 2 * u);
  }
  ctx.restore();
}

function drawEndCard(ctx, W, H, u, brand, into, logo) {
  const tint = TINT_HEX[brand.tint] ?? TINT_HEX.cyan;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = tint;
  ctx.fillRect(0, H - 14 * u, W * ease(into / 0.7), 14 * u);
  ctx.save();
  ctx.globalAlpha = ease(into / 0.35);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let y = H / 2 - 20 * u;
  if (logo) {
    drawInto(ctx, logo, W / 2 - 75 * u, y - 190 * u, 150 * u, 150 * u, "contain");
    y += 40 * u;
  }
  const big = fitText(ctx, brand.handle || brand.name || "Thanks for watching", W * 0.84, { max: 88 * u, min: 36 * u, maxLines: 2, weight: 800, family: brand.font });
  ctx.fillStyle = INK;
  y = lines(ctx, big.lines, W / 2, y + big.px * 0.4, big.px);
  if (brand.cta && (brand.handle || brand.name)) {
    font(ctx, 30 * u, { weight: 500, family: brand.font, condensed: false });
    ctx.fillStyle = "#b9b4ab";
    ctx.fillText(brand.cta, W / 2, y - big.px * 0.45 + 30 * u);
  }
  font(ctx, 21 * u, { weight: 500, condensed: false });
  ctx.fillStyle = "#8a867e";
  ctx.fillText("Made with MyFAST", W / 2, H - 50 * u);
  ctx.restore();
}

/** Small and see-through, in the corner captions and lower thirds don't use. */
function drawWatermark(ctx, W, u, logo) {
  ctx.save();
  ctx.globalAlpha = 0.62;
  const x = 22 * u;
  const y = 22 * u;
  if (logo) drawInto(ctx, logo, x, y, 54 * u, 54 * u, "contain");
  const lx = logo ? x + 66 * u : x;
  const ly = logo ? y + 27 * u : y + 11 * u;
  BARS.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(lx + i * 4.4 * u, ly - 8 * u, 3.8 * u, 16 * u);
  });
  font(ctx, 17 * u, { weight: 650, condensed: false });
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgb(0 0 0 / 0.7)";
  ctx.shadowBlur = 5 * u;
  ctx.fillStyle = "#fff";
  ctx.fillText("Made with MyFAST", lx + 35 * u, ly + 1 * u);
  ctx.restore();
}

/**
 * @param {CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D} ctx
 * @param {{ project: object, at: ReturnType<import("./project.js").locate>, frame: CanvasImageSource | null,
 *   images: Map<string, CanvasImageSource>, scratch: OffscreenCanvas | HTMLCanvasElement, focus?: object[] }} o
 */
export function drawFrame(ctx, W, H, { project, at, frame, images, scratch, focus }) {
  const u = Math.min(W, H) / 720;
  const { brand } = project;
  const logo = images.get("logo");
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.textAlign = "left";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  if (!at) return;
  const { piece, into, sourceSec } = at;
  if (piece.kind === "end") return drawEndCard(ctx, W, H, u, brand, into, logo);
  if (piece.kind === "break" && piece.item.kind === "card") drawAdCard(ctx, W, H, piece.item, into, { brand, images });
  else if (frame) drawPicture(ctx, W, H, frame, { fit: project.fit, focus: piece.kind === "source" ? focusAt(focus, sourceSec) : 0.5, scratch });
  if (piece.kind === "source") {
    const showing = overlaysAt(project.overlays, sourceSec);
    for (const o of showing) drawOverlay(ctx, W, H, u, o, sourceSec, { brand, images });
    const cue = project.captions.on ? cueAt(project.captions.cues, sourceSec) : null;
    if (cue) drawCaption(ctx, W, H, u, cue, showing.some((o) => o.type === "lower" || o.type === "product" || (o.type === "qr" && W >= H)));
    if (showing.some((o) => o.sponsored)) drawSponsored(ctx, W, u);
  } else if (piece.item.sponsored) drawSponsored(ctx, W, u);
  drawWatermark(ctx, W, u, logo);
}

/** Loads the display face for canvas text in this context (window or worker). */
export async function loadCanvasFont(url) {
  if (!url) return;
  try {
    const face = new FontFace("MyFAST Display", `url(${url})`, { weight: "100 900", stretch: "62% 125%" });
    (self.fonts ?? document.fonts).add(await face.load());
  } catch {
    // The fallback families still render.
  }
}
