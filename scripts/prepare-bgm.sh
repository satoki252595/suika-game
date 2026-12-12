#!/usr/bin/env bash
# Optimize and drop Google Flow Music tracks into the game.
#
# Usage:
#   scripts/prepare-bgm.sh <normal.mp3|wav> <fever.mp3|wav>
#   scripts/prepare-bgm.sh --from-dir <dir-with-bgm-normal.mp3-and-bgm-fever.mp3>
#
# Each source is trimmed of head/tail silence, loudness-normalized
# (ffmpeg loudnorm, -16 LUFS), and written as a lightweight MP3
# (128 kbps) into public/audio/. Finally public/audio/tracks.json
# is updated so the new tracks are picked up on the next load.
#
# Requires ffmpeg on PATH. A missing source is an error (exit 1).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
AUDIO_DIR="$ROOT/public/audio"
mkdir -p "$AUDIO_DIR"

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "error: ffmpeg is required (brew install ffmpeg / apt install ffmpeg)" >&2
  exit 1
fi

trim_and_normalize() {
  local src="$1" dst="$2"
  echo "==> $src -> $dst"
  # silenceremove trims leading/trailing silence;
  # loudnorm (single pass) gives a consistent -16 LUFS / -1.5 dBTP.
  ffmpeg -y -hide_banner -loglevel error -i "$src" \
    -af "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,loudnorm=I=-16:TP=-1.5:LRA=11" \
    -codec:a libmp3lame -b:a 128k -ar 44100 -ac 2 "$dst"
}

resolve_from_dir() {
  local dir="$1"
  local n="" f=""
  for cand in "$dir/bgm-normal.mp3" "$dir/bgm-normal.wav" "$dir/normal.mp3" "$dir/normal.wav"; do
    [ -f "$cand" ] && n="$cand" && break
  done
  for cand in "$dir/bgm-fever.mp3" "$dir/bgm-fever.wav" "$dir/fever.mp3" "$dir/fever.wav"; do
    [ -f "$cand" ] && f="$cand" && break
  done
  echo "$n|$f"
}

if [ "${1:-}" = "--from-dir" ]; then
  dir="${2:-}"
  if [ -z "$dir" ]; then echo "error: --from-dir needs a directory" >&2; exit 1; fi
  IFS='|' read -r SRC_NORMAL SRC_FEVER < <(resolve_from_dir "$dir")
else
  SRC_NORMAL="${1:-}"
  SRC_FEVER="${2:-}"
fi

if [ -z "${SRC_NORMAL:-}" ] || [ ! -f "$SRC_NORMAL" ]; then
  echo "error: normal track not found: ${SRC_NORMAL:-<missing>}" >&2
  exit 1
fi
if [ -z "${SRC_FEVER:-}" ] || [ ! -f "$SRC_FEVER" ]; then
  echo "error: fever track not found: ${SRC_FEVER:-<missing>}" >&2
  exit 1
fi

trim_and_normalize "$SRC_NORMAL" "$AUDIO_DIR/bgm-normal.mp3"
trim_and_normalize "$SRC_FEVER" "$AUDIO_DIR/bgm-fever.mp3"

cat > "$AUDIO_DIR/tracks.json" <<'JSON'
{
  "normal": "./audio/bgm-normal.mp3",
  "fever": "./audio/bgm-fever.mp3"
}
JSON

echo "done: public/audio/bgm-normal.mp3 + public/audio/bgm-fever.mp3"
echo "tracks.json updated. Rebuild (npm run build) and re-verify."
