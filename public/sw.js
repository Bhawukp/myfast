/*
 * MyFAST service worker: makes the app installable and the TV guide work offline.
 * - Pages: network first (a new deploy is never hidden); offline, the cached copy, else the cached guide.
 * - Hashed build assets and fonts: cache first (they never change under the same URL).
 * - Never cached: live playlists, beacons, media segments, AI models (other hosts), anything non-GET.
 */
const VERSION = "myfast-v2";
const MAX_ENTRIES = 220;
const SHELL = ["/guide", "/library"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Keeps the newest files only, so old deploys' assets don't pile up on the viewer's disk. */
async function store(req, res) {
  const cache = await caches.open(VERSION);
  await cache.put(req, res);
  const keys = await cache.keys();
  const extra = keys.filter((k) => new URL(k.url).pathname.startsWith("/_next/")).slice(0, Math.max(0, keys.length - MAX_ENTRIES));
  await Promise.all(extra.map((k) => cache.delete(k)));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/live/") || url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            // Copy before the page reads the body: a used response can't be cloned.
            const copy = res.clone();
            event.waitUntil(caches.open(VERSION).then((c) => c.put(req, copy)));
          }
          return res;
        })
        .catch(async () => (await caches.match(req)) || (await caches.match("/guide")) || Response.error()),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/_next/image")) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              event.waitUntil(store(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});
