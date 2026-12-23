#!/usr/bin/env node
// Serves ./media with CORS + correct MIME types, mimicking the production media host.
//   npm run media:serve [-- --port 4100]
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";

const ROOT = resolve(import.meta.dirname, "..", "media");
const portFlag = process.argv.indexOf("--port");
const PORT = Number(portFlag > -1 ? process.argv[portFlag + 1] : 4100);

const TYPES = {
  ".mpd": "application/dash+xml",
  ".m3u8": "application/vnd.apple.mpegurl",
  ".m4s": "video/iso.segment",
  ".mp4": "video/mp4",
  ".vtt": "text/vtt",
  ".html": "text/html; charset=utf-8",
};

createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Range");
  res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range");
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  if (req.method !== "GET" && req.method !== "HEAD") return res.writeHead(405).end();

  const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!path.startsWith(ROOT + sep)) return res.writeHead(403).end();

  try {
    const info = await stat(path);
    if (!info.isFile()) throw new Error("not a file");
    res.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream", "Content-Length": info.size });
    if (req.method === "HEAD") return res.end();
    createReadStream(path).pipe(res);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT, () => console.log(`media: http://localhost:${PORT}/ → ${ROOT}`));
