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

export const ExitFullscreenIcon = () => (
  <svg {...common}>
    <path d="M7 3v4H3M11 3v4h4M7 15v-4H3M11 15v-4h4" />
  </svg>
);

export const PipIcon = () => (
  <svg {...common}>
    <rect x="2.5" y="3.5" width="13" height="11" rx="1.5" />
    <rect x="9" y="9" width="5" height="4" rx="0.5" fill="currentColor" stroke="none" />
  </svg>
);

export const ChannelUpIcon = () => (
  <svg {...common}>
    <path d="m5 11 4-4 4 4" />
  </svg>
);

export const ChannelDownIcon = () => (
  <svg {...common}>
    <path d="m5 7 4 4 4-4" />
  </svg>
);

export const StatsIcon = () => (
  <svg {...common}>
    <path d="M3 15V9M7.5 15V5M12 15v-4M16 15V3" />
  </svg>
);

export const CloseIcon = () => (
  <svg {...common}>
    <path d="m4.5 4.5 9 9M13.5 4.5l-9 9" />
  </svg>
);

export const StarIcon = ({ filled = false }) => (
  <svg {...common}>
    <path
      d="m9 2.6 1.95 3.95 4.36.64-3.16 3.07.75 4.34L9 12.55l-3.9 2.05.75-4.34L2.7 7.19l4.36-.64L9 2.6Z"
      fill={filled ? "currentColor" : "none"}
    />
  </svg>
);
