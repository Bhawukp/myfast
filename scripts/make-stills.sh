#!/usr/bin/env bash
# Extracts one key-art still per title from its CC-licensed stream (CC BY allows this with attribution).
#   bash scripts/make-stills.sh
set -euo pipefail
OUT="$(cd "$(dirname "$0")/.." && pwd)/src/assets/stills"
mkdir -p "$OUT"
# id | seconds | source rendition (direct media, not DASH: ffmpeg has no DASH demuxer)
STILLS=(
  "sintel-hero|700|https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/v-1080p-4500k-libx264.mp4"
  "sintel|330|https://storage.googleapis.com/shaka-demo-assets/sintel-mp4-only/v-1080p-4500k-libx264.mp4"
  "tears-of-steel|200|https://test-streams.mux.dev/tos_ismc/tos_1080p/index.m3u8"
  "big-buck-bunny|70|https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8"
)
for row in "${STILLS[@]}"; do
  IFS="|" read -r id t url <<<"$row"
  echo "still: $id @ ${t}s"
  ffmpeg -hide_banner -loglevel error -y -ss "$t" -i "$url" -frames:v 1 \
    -vf "scale=1600:900:force_original_aspect_ratio=increase,crop=1600:900" -q:v 3 "$OUT/$id.jpg"
done
ls -lh "$OUT"
