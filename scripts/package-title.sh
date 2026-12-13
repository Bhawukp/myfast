#!/usr/bin/env bash
# Packages a source video into CMAF HLS + DASH (one set of segments, two manifests).
#
#   npm run media:package -- <input-file> <title-id> [--seconds N]
#
# Output: media/<title-id>/{manifest.mpd, master.m3u8, video_<h>p/, audio/}
# Ladder: renditions above the source height are skipped. Keyframes are forced every
# SEGMENT seconds so all renditions are segment-aligned (required for clean ABR switches).
set -euo pipefail

SEGMENT=4
LADDER=( "1080:5000k:6000k" "720:2800k:3400k" "480:1200k:1500k" "360:700k:900k" )

die() { echo "error: $*" >&2; exit 1; }

[[ $# -ge 2 ]] || die "usage: npm run media:package -- <input-file> <title-id> [--seconds N]"
INPUT=$1; ID=$2; shift 2
TRIM=()
if [[ ${1:-} == "--seconds" ]]; then TRIM=(-t "${2:?--seconds needs a value}"); fi

[[ -f $INPUT ]] || die "input not found: $INPUT"
[[ $ID =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || die "title-id must be kebab-case: $ID"
command -v ffmpeg >/dev/null || die "ffmpeg not found (brew install ffmpeg)"
PACKAGER=${PACKAGER:-$(command -v packager || echo "$HOME/.local/bin/packager")}
[[ -x $PACKAGER ]] || die "Shaka Packager not found; set PACKAGER=/path/to/packager"

ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT="$ROOT/media/$ID"
WORK="$ROOT/media/.work/$ID"
rm -rf "$OUT" "$WORK"; mkdir -p "$OUT" "$WORK"

SRC_H=$(ffprobe -v error -select_streams v:0 -show_entries stream=height -of csv=p=0 "$INPUT")
HAS_AUDIO=$(ffprobe -v error -select_streams a:0 -show_entries stream=index -of csv=p=0 "$INPUT" || true)
echo "source: ${SRC_H}p, audio: $([[ -n $HAS_AUDIO ]] && echo yes || echo no)"

PKG_ARGS=()
for rung in "${LADDER[@]}"; do
  IFS=: read -r H RATE MAX <<<"$rung"
  (( H <= SRC_H )) || continue
  echo "encoding ${H}p @ ${RATE}"
  ffmpeg -hide_banner -loglevel error -y -i "$INPUT" ${TRIM[@]+"${TRIM[@]}"} -an \
    -vf "scale=-2:${H}:flags=lanczos,format=yuv420p,setsar=1" \
    -c:v libx264 -preset medium -profile:v high -b:v "$RATE" -maxrate "$MAX" -bufsize "$MAX" \
    -force_key_frames "expr:gte(t,n_forced*${SEGMENT})" -sc_threshold 0 \
    "$WORK/video_${H}p.mp4"
  PKG_ARGS+=("in=$WORK/video_${H}p.mp4,stream=video,init_segment=$OUT/video_${H}p/init.mp4,segment_template=$OUT/video_${H}p/\$Number\$.m4s,playlist_name=video_${H}p.m3u8")
done
(( ${#PKG_ARGS[@]} > 0 )) || die "source is smaller than the lowest rung (360p)"

if [[ -n $HAS_AUDIO ]]; then
  echo "encoding audio"
  ffmpeg -hide_banner -loglevel error -y -i "$INPUT" ${TRIM[@]+"${TRIM[@]}"} -vn -c:a aac -b:a 128k -ac 2 -ar 48000 "$WORK/audio.mp4"
  PKG_ARGS+=("in=$WORK/audio.mp4,stream=audio,init_segment=$OUT/audio/init.mp4,segment_template=$OUT/audio/\$Number\$.m4s,playlist_name=audio.m3u8,hls_group_id=audio,hls_name=Original")
fi

echo "packaging CMAF → HLS + DASH"
"$PACKAGER" "${PKG_ARGS[@]}" \
  --segment_duration "$SEGMENT" \
  --generate_static_live_mpd \
  --hls_playlist_type VOD \
  --mpd_output "$OUT/manifest.mpd" \
  --hls_master_playlist_output "$OUT/master.m3u8" \
  --quiet

rm -rf "$WORK"
echo "done: $OUT"
echo "preview: npm run media:serve, then open http://localhost:3000/?src=http://localhost:4100/$ID/manifest.mpd"
