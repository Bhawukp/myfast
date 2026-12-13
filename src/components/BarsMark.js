const BARS = ["yellow", "cyan", "green", "magenta", "red", "blue"];

/** The brand mark: SMPTE colour bars, the first thing every TV station ever broadcast. */
export function BarsMark({ className, stretch = false }) {
  return (
    <svg className={className} viewBox="0 0 24 16" preserveAspectRatio={stretch ? "none" : undefined} aria-hidden="true" focusable="false">
      {BARS.map((bar, i) => (
        <rect key={bar} x={i * 4} y="0" width="4" height="16" fill={`var(--bar-${bar})`} />
      ))}
    </svg>
  );
}
