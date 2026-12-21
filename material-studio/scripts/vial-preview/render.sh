#!/bin/bash
# Run on a Mac with Metal, Swift and the project's backend environment.
# Render to a fresh directory for review. After publishing, refresh the matching
# sample_files hashes in backend/templates/studio.json and restart the API.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d "${TMPDIR:-/tmp}/vial-preview.XXXXXX")"
echo "Preview files: $out"
ffmpeg="${FFMPEG:-$("$here/../../backend/.venv/bin/python" -c 'import imageio_ffmpeg as ff; print(ff.get_ffmpeg_exe())')}"
swiftc -O "$here/render.swift" -o "$out/render"
cd "$out"
film() {
  local name=$1 mode=$2 samples=$3
  ./render "$here/glass.metal" "$mode" 540 0:191 "$samples" |
    "$ffmpeg" -nostdin -hide_banner -loglevel error -f rawvideo -pixel_format rgba \
      -video_size 540x960 -framerate 24 -i pipe:0 \
      -vf 'scale=out_color_matrix=bt709,format=yuv420p,hqdn3d=3.3:2.5:3.5:2,bilateral=sigmaS=1.3:sigmaR=.085:planes=1,gblur=sigma=.32' \
      -colorspace bt709 -color_trc bt709 -color_primaries bt709 -an -c:v libx264 \
      -preset medium -threads 4 -crf 16 -maxrate 2590k -bufsize 2800k -g 48 \
      -movflags +faststart "vial-$name.mp4"
}
poster() {
  "$ffmpeg" -nostdin -hide_banner -loglevel error -ss "$2" -i "vial-$1.mp4" \
    -frames:v 1 -c:v libwebp -quality 93 "$3.webp"
}
film line 0 36
film freeze 1 20
film copper 2 32
film series 3 24
poster line 5.74 vial-line
poster freeze 6.1 vial-freeze
poster copper 0.5 vial-copper
poster series 3.47 vial-series
poster line 0.36 cleanroom
poster freeze 7.5 chamber
poster series 6.17 range
