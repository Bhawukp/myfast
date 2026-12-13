const common = {
  width: 18,
  height: 18,
  viewBox: "0 0 18 18",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
};

export const PlayIcon = () => (
  <svg {...common}>
    <path d="M5 3.5v11l9-5.5-9-5.5Z" fill="currentColor" />
  </svg>
);

export const PauseIcon = () => (
  <svg {...common}>
    <path d="M5.5 3.5v11M12.5 3.5v11" strokeWidth="2.2" />
  </svg>
);

export const SoundIcon = () => (
  <svg {...common}>
    <path d="M3 7v4h3l4 3.5v-11L6 7H3Z" fill="currentColor" />
    <path d="M12.5 6.5a3.5 3.5 0 0 1 0 5M14.5 4.5a6.4 6.4 0 0 1 0 9" />
  </svg>
);

export const MutedIcon = () => (
  <svg {...common}>
    <path d="M3 7v4h3l4 3.5v-11L6 7H3Z" fill="currentColor" />
    <path d="m12.5 7 4 4M16.5 7l-4 4" />
  </svg>
);

export const FullscreenIcon = () => (
  <svg {...common}>
    <path d="M3 7V3h4M15 7V3h-4M3 11v4h4M15 11v4h-4" />
  </svg>
);
