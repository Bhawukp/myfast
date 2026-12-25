const isDev = process.env.NODE_ENV !== "production";

/**
 * Streams and user channels can come from any host, so media/connect are open. http: is allowed on
 * purpose: on an https deployment the browser's mixed-content rules already block insecure media, and
 * the probe explains that to the user; on localhost it lets the local media server work.
 * Next's inline bootstrap scripts need 'unsafe-inline' (a nonce would make every page dynamic).
 */
function csp({ embed }) {
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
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
        source: "/((?!embed).*)",
        headers: [...common, { key: "Content-Security-Policy", value: csp({ embed: false }) }, { key: "X-Frame-Options", value: "SAMEORIGIN" }],
      },
      { source: "/embed", headers: [...common, { key: "Content-Security-Policy", value: csp({ embed: true }) }] },
    ];
  },
};

export default nextConfig;
