const isDev = process.env.NODE_ENV !== "production";

/**
 * Streams and user channels can come from any host, so media/connect are open. http: is allowed on
 * purpose: on an https deployment the browser's mixed-content rules already block insecure media, and
 * the probe explains that to the user; on localhost it lets the local media server work.
 * Next's inline bootstrap scripts need 'unsafe-inline' (a nonce would make every page dynamic).
 * Only the Ad Lab may load Google's IMA SDK (client-side ads demo) and its ad iframes.
 */
const IMA =
  "https://imasdk.googleapis.com https://*.googlesyndication.com https://*.doubleclick.net https://*.googleadservices.com https://*.2mdn.net https://*.adtrafficquality.google";

function csp({ embed, ima = false }) {
  return [
    "default-src 'self'",
    // LiveDub: ONNX Runtime's WebAssembly comes from jsDelivr and is instantiated from a blob.
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https://cdn.jsdelivr.net${isDev ? " 'unsafe-eval'" : ""}${ima ? ` ${IMA}` : ""}`,
    // Served over http (localhost), the SDK frames itself over http too.
    ...(ima ? [`frame-src ${IMA} http://imasdk.googleapis.com`] : []),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self'",
    "media-src 'self' blob: data: https: http:",
    `connect-src 'self' https: http:${isDev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-ancestors ${embed ? "*" : "'self'"}`,
  ].join("; ");
}

const common = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  cacheComponents: true,
  // e2e builds (inlined test env) go to their own folder so they never mix with a production build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Hide the floating Next.js badge in dev; compile/runtime errors still show.
  devIndicators: false,
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/((?!embed|ads).*)",
        headers: [...common, { key: "Content-Security-Policy", value: csp({ embed: false }) }, { key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
      { source: "/embed", headers: [...common, { key: "Content-Security-Policy", value: csp({ embed: true }) }] },
      {
        source: "/ads",
        headers: [...common, { key: "Content-Security-Policy", value: csp({ embed: false, ima: true }) }, { key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
    ];
  },
};

export default nextConfig;
