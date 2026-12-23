import { ImageResponse } from "next/og";
import { SITE } from "@/lib/site.js";

export const alt = `${SITE.name}: free TV channels in your browser`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BARS = ["#d8c04a", "#45b5c4", "#5fae63", "#b9508a", "#d2553c", "#4f6bd6"];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0c0d0f", color: "#ece7de", padding: 72 }}>
        <div style={{ display: "flex", height: 220, marginBottom: 56 }}>
          {BARS.map((c) => (
            <div key={c} style={{ flex: 1, background: c }} />
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 28, letterSpacing: 4, color: "#b9b4ab" }}>
          <div style={{ width: 16, height: 16, borderRadius: 8, background: "#ff4d2e" }} />
          ON AIR NOW
        </div>
        <div style={{ fontSize: 112, fontWeight: 800, letterSpacing: -2, marginTop: 8 }}>{SITE.name}</div>
        <div style={{ fontSize: 40, color: "#b9b4ab" }}>Free 24/7 TV channels in your browser. Make your own in a minute.</div>
      </div>
    ),
    size,
  );
}
