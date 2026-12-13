// Turns Shaka errors into something a viewer can act on. Categories: shaka.util.Error.Category.
const CATEGORIES = {
  1: { name: "Network", message: "The stream's server couldn't be reached or refused the request." },
  2: { name: "Text", message: "The subtitles for this programme couldn't be read." },
  3: { name: "Media", message: "This browser couldn't decode the video." },
  4: { name: "Manifest", message: "The stream's manifest is malformed or unsupported." },
  5: { name: "Streaming", message: "Playback stopped while fetching the stream." },
  6: { name: "DRM", message: "This programme is protected and the licence couldn't be obtained." },
  7: { name: "Player", message: "The player hit an internal problem." },
};

export const LOAD_INTERRUPTED = 7000;

export function describePlaybackError(error) {
  if (error?.code === "UNSUPPORTED") {
    return { code: "—", category: "Browser", message: "This browser doesn't support adaptive streaming (Media Source Extensions)." };
  }
  const category = CATEGORIES[error?.category];
  return {
    code: error?.code ?? "?",
    category: category?.name ?? "Unknown",
    message: category?.message ?? "Something went wrong while playing this stream.",
  };
}
