#!/usr/bin/env node
/**
 * Builds the LiveDub browser extension (Chrome, Edge, Brave and other Chromium 116+ browsers):
 *   npm run extension           → extension/dist (load unpacked) and extension/livedub-extension.zip
 * Extensions may not run remote code, so ONNX Runtime's WebAssembly is copied in. Model weights are data:
 * they download from Hugging Face on first use and stay cached.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXT = path.join(ROOT, "extension");
const OUT = path.join(EXT, "dist");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(path.join(OUT, "icons"), { recursive: true });
mkdirSync(path.join(OUT, "ort"));

const common = { bundle: true, minify: true, target: "chrome116", outdir: OUT, legalComments: "none", logLevel: "warning", conditions: ["browser", "import"] };
await build({
  ...common,
  format: "esm",
  entryPoints: { background: `${EXT}/src/background.js`, offscreen: `${EXT}/src/offscreen.js`, popup: `${EXT}/src/popup.js`, worker: `${ROOT}/src/lib/livedub/livedub.worker.js` },
});
await build({ ...common, format: "iife", entryPoints: { content: `${EXT}/src/content.js` }, loader: { ".css": "text" } });

for (const f of ["manifest.json", "popup.html", "popup.css", "offscreen.html"]) cpSync(path.join(EXT, f), path.join(OUT, f));
cpSync(path.join(ROOT, "LICENSE"), path.join(OUT, "LICENSE"));
for (const ext of ["mjs", "wasm"]) cpSync(path.join(ROOT, `node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.${ext}`), path.join(OUT, `ort/ort-wasm-simd-threaded.asyncify.${ext}`));
for (const size of [16, 48, 128]) await sharp(path.join(ROOT, "public/icons/icon-512.png")).resize(size, size).png().toFile(path.join(OUT, `icons/${size}.png`));

const zip = path.join(EXT, "livedub-extension.zip");
rmSync(zip, { force: true });
// bsdtar (Windows, macOS) writes zips; Linux has zip.
const win = process.platform === "win32";
const r =
  process.platform === "linux"
    ? spawnSync("zip", ["-qr", zip, "."], { cwd: OUT, stdio: "inherit" })
    : spawnSync(win ? path.join(process.env.SystemRoot, "System32/tar.exe") : "tar", ["-a", "-cf", zip, "-C", OUT, "."], { stdio: "inherit" });
if (r.status !== 0) throw new Error("zip failed");
const mb = (f) => `${(statSync(f).size / 1e6).toFixed(1)} MB`;
console.log(`LiveDub ${JSON.parse(readFileSync(path.join(EXT, "manifest.json"))).version}: extension/dist · ${path.basename(zip)} ${mb(zip)}`);
