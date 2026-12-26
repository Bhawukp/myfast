export const DEFAULTS = { target: "hi", mode: "subtitles", size: "m", model: "auto" };
export const IDLE = { status: "idle", tabId: null };

export async function getSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
}
