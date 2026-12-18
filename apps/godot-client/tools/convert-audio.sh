#!/bin/sh
# Makes apps/godot-client/audio/ from the web client's music and effects
# (packages/client/public/audio). Godot cannot decode .m4a, so those are
# re-encoded to MP3; .mp3 files are copied as they are. Needs ffmpeg.
# The output is generated, not committed (see .gitignore).
set -e
cd "$(dirname "$0")/.."
src=../../packages/client/public/audio
mkdir -p audio
for f in "$src"/*.m4a; do
  out="audio/$(basename "${f%.m4a}").mp3"
  [ -f "$out" ] || ffmpeg -loglevel error -y -i "$f" -vn -c:a libmp3lame -q:a 4 "$out"
done
cp "$src"/*.mp3 audio/
ls -la audio
