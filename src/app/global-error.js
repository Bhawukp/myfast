"use client";

/** Last-resort boundary: replaces the root layout, so it can't rely on app CSS or fonts. */
export default function GlobalError({ reset }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#0c0d0f", color: "#ece7de", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ textAlign: "center", padding: 24 }}>
          <p style={{ letterSpacing: "0.1em", textTransform: "uppercase", fontSize: 12, color: "#ff4d2e" }}>Technical difficulties</p>
          <h1 style={{ fontSize: 40, margin: "8px 0 24px" }}>We&rsquo;ll be right back</h1>
          <button type="button" onClick={() => reset()} style={{ height: 44, padding: "0 20px", borderRadius: 10, border: 0, background: "#ece7de", color: "#0c0d0f", fontWeight: 700, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
