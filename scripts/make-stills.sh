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
  "elephants-dream|457|https://video.blender.org/object-storage/web_videos/cccc3e60-0291-4ecc-aa56-39b2e2c7d0d5-720.mp4"
  "cosmos-laundromat|379|https://video.blender.org/object-storage/web_videos/f507dfdc-e73e-45a4-9778-d758cbe1ce96-804.mp4"
  "spring|324|https://video.blender.org/object-storage/web_videos/3d95fb3d-c866-42c8-9db1-fe82f48ccb95-804.mp4"
  "sprite-fright|541|https://video.blender.org/object-storage/web_videos/a69d68a5-a0e0-4a80-9d66-49f093c97aaf-804.mp4"
  "charge|162|https://video.blender.org/object-storage/web_videos/020223f7-9721-4288-afab-71594f8d2411-1608.mp4"
  "wing-it|76|https://video.blender.org/object-storage/web_videos/9178581e-4d24-4a67-adf2-a30eadfaf32f-1080.mp4"
)
ONLY=${1:-}
for row in "${STILLS[@]}"; do
  IFS="|" read -r id t url <<<"$row"
  [[ -z $ONLY || $ONLY == "$id" ]] || continue
  echo "still: $id @ ${t}s"
  ffmpeg -hide_banner -loglevel error -y -ss "$t" -i "$url" -frames:v 1 \
    -vf "scale=1600:900:force_original_aspect_ratio=increase,crop=1600:900" -q:v 3 "$OUT/$id.jpg"
done
ls -lh "$OUT"
