#!/usr/bin/env bash
# Packages a source video into MyFAST's house broadcast format: CMAF HLS + DASH, one set of segments.
#
#   npm run media:package -- <input-file-or-url> <title-id> [--seconds N]
#
# Every title gets an identical format so programmes can be stitched into one live stream without a hiccup:
#   - picture letterboxed into a fixed 16:9 frame (black bars), 24 fps
#   - video 1280x720 only (one rung keeps the media host small), H.264 High @ level 3.1 (avc1.64001f),
#     capped-quality encoding (CRF with a max bitrate) so simple animation costs fewer bytes
#   - audio AAC-LC 96 kb/s stereo 48 kHz, in its own track (5.1 sources are downmixed)
#   - keyframes exactly every 4 s, 4-second segments
#
# Output: media/<title-id>/{manifest.mpd, master.m3u8, v720/, v360/, audio/}
set -euo pipefail

SEGMENT=4
FPS=24
#        name  width height crf maxrate bufsize
LADDER=( "v720:1280:720:23:1100k:2200k" )

die() { echo "error: $*" >&2; exit 1; }

[[ $# -ge 2 ]] || die "usage: npm run media:package -- <input-file-or-url> <title-id> [--seconds N]"
INPUT=$1; ID=$2; shift 2
TRIM=()
if [[ ${1:-} == "--seconds" ]]; then TRIM=(-t "${2:?--seconds needs a value}"); fi

[[ -f $INPUT || $INPUT =~ ^https?:// ]] || die "input not found: $INPUT"
[[ $ID =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || die "title-id must be kebab-case: $ID"
command -v ffmpeg >/dev/null || die "ffmpeg not found (brew install ffmpeg)"
PACKAGER=${PACKAGER:-$(command -v packager || command -v packager.exe || echo "$HOME/.local/bin/packager")}
[[ -x $PACKAGER ]] || die "Shaka Packager not found; set PACKAGER=/path/to/packager"

# pwd -W gives a Windows path (E:/…) under Git Bash, which native Windows binaries need.
ROOT=$(cd "$(dirname "$0")/.." && (pwd -W 2>/dev/null || pwd))
OUT="$ROOT/media/$ID"
WORK="$ROOT/media/.work/$ID"
rm -rf "$OUT" "$WORK"; mkdir -p "$OUT" "$WORK"

HAS_AUDIO=$(ffprobe -v error -select_streams a:0 -show_entries stream=index -of csv=p=0 "$INPUT" || true)
echo "[$ID] audio: $([[ -n $HAS_AUDIO ]] && echo yes || echo no)"

PKG_ARGS=()
for rung in "${LADDER[@]}"; do
  IFS=: read -r NAME W H CRF MAX BUF <<<"$rung"
  echo "[$ID] encoding $NAME (${W}x${H})"
  ffmpeg -hide_banner -loglevel error -y -i "$INPUT" ${TRIM[@]+"${TRIM[@]}"} -an \
    -vf "fps=$FPS,scale=$W:$H:force_original_aspect_ratio=decrease:flags=lanczos,pad=$W:$H:(ow-iw)/2:(oh-ih)/2:black,format=yuv420p,setsar=1" \
    -c:v libx264 -preset medium -profile:v high -level 3.1 -crf "$CRF" -maxrate "$MAX" -bufsize "$BUF" \
    -g $((SEGMENT * FPS)) -keyint_min $((SEGMENT * FPS)) -sc_threshold 0 -force_key_frames "expr:gte(t,n_forced*${SEGMENT})" \
    "$WORK/$NAME.mp4"
  PKG_ARGS+=("in=$WORK/$NAME.mp4,stream=video,init_segment=$OUT/$NAME/init.mp4,segment_template=$OUT/$NAME/\$Number\$.m4s,playlist_name=$NAME.m3u8")
done

if [[ -n $HAS_AUDIO ]]; then
  echo "[$ID] encoding audio"
  # Pad (or cut) the audio to the picture's length: the live stitcher lays programmes end to end, and a
  # soundtrack that ends early would leave a hole in the audio timeline.
  VDUR=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$WORK/v720.mp4")
  ffmpeg -hide_banner -loglevel error -y -i "$INPUT" ${TRIM[@]+"${TRIM[@]}"} -vn -af apad -t "$VDUR" -c:a aac -b:a 96k -ac 2 -ar 48000 "$WORK/audio.mp4"
  PKG_ARGS+=("in=$WORK/audio.mp4,stream=audio,init_segment=$OUT/audio/init.mp4,segment_template=$OUT/audio/\$Number\$.m4s,playlist_name=audio.m3u8,hls_group_id=audio,hls_name=Original")
fi

echo "[$ID] packaging CMAF → HLS + DASH"
"$PACKAGER" "${PKG_ARGS[@]}" \
  --segment_duration "$SEGMENT" \
  --generate_static_live_mpd \
  --hls_playlist_type VOD \
  --mpd_output "$OUT/manifest.mpd" \
  --hls_master_playlist_output "$OUT/master.m3u8" \
  --quiet

rm -rf "$WORK"
echo "[$ID] done: $(du -sh "$OUT" | cut -f1)  $OUT"
