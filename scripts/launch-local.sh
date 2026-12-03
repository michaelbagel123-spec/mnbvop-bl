#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MODE="${1:-dev}"
VERSION="${RIVULET_VERSION:-v0.34.0}"
CACHE_ROOT="${XDG_CACHE_HOME:-$HOME/.cache}/alfamvies"
DATA_ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/alfamvies/rivulet"
INSTALL_DIR="$CACHE_ROOT/rivulet/$VERSION"
LOG_FILE="$DATA_ROOT/rivulet.log"
RIVULET_BASE_URL="${RIVULET_BASE_URL:-http://127.0.0.1:11470}"
OWN_RIVULET=0
RIVULET_PID=""

case "$(uname -m)" in
  x86_64|amd64) ASSET="rivulet-engine_Linux_x86_64.tar.gz" ;;
  aarch64|arm64) ASSET="rivulet-engine_Linux_arm64.tar.gz" ;;
  armv7l|armv7*) ASSET="rivulet-engine_Linux_armv7.tar.gz" ;;
  *) echo "Unsupported CPU architecture for the bundled Rivulet launcher: $(uname -m)" >&2; exit 1 ;;
esac

if ! command -v curl >/dev/null 2>&1 || ! command -v tar >/dev/null 2>&1; then
  echo "Installing curl and tar..."
  sudo apt-get update
  sudo apt-get install -y curl tar
fi

if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v ffprobe >/dev/null 2>&1; then
  echo "Installing FFmpeg (required for browser-compatible HLS playback)..."
  sudo apt-get update
  sudo apt-get install -y ffmpeg
fi

mkdir -p "$INSTALL_DIR" "$DATA_ROOT"
RIVULET_BIN="$(find "$INSTALL_DIR" -type f -name rivulet-engine -print -quit 2>/dev/null || true)"

if [[ -z "$RIVULET_BIN" || ! -x "$RIVULET_BIN" ]]; then
  ARCHIVE="$INSTALL_DIR/$ASSET"
  echo "Installing Rivulet Engine $VERSION..."
  curl -fL --retry 3 "https://github.com/rivulet-kodi/rivulet-engine/releases/download/$VERSION/$ASSET" -o "$ARCHIVE"
  tar -xzf "$ARCHIVE" -C "$INSTALL_DIR"
  RIVULET_BIN="$(find "$INSTALL_DIR" -type f -name rivulet-engine -print -quit)"
  chmod +x "$RIVULET_BIN"
fi

if ! curl -fsS "$RIVULET_BASE_URL/openapi.json" >/dev/null 2>&1; then
  echo "Starting local Rivulet playback engine..."
  BIND_ADDRESS=127.0.0.1 HTTP_PORT=11470 HTTPS_PORT=0 APP_PATH="$DATA_ROOT" \
    "$RIVULET_BIN" >"$LOG_FILE" 2>&1 &
  RIVULET_PID=$!
  OWN_RIVULET=1

  READY=0
  for _ in $(seq 1 40); do
    if curl -fsS "$RIVULET_BASE_URL/openapi.json" >/dev/null 2>&1; then READY=1; break; fi
    if ! kill -0 "$RIVULET_PID" 2>/dev/null; then break; fi
    sleep 0.5
  done
  if [[ "$READY" -ne 1 ]]; then
    echo "Rivulet did not start. Its log is at $LOG_FILE" >&2
    tail -80 "$LOG_FILE" >&2 || true
    exit 1
  fi
else
  echo "Using the Rivulet playback engine already running at $RIVULET_BASE_URL"
fi

cleanup() {
  if [[ "$OWN_RIVULET" -eq 1 && -n "$RIVULET_PID" ]]; then
    kill "$RIVULET_PID" 2>/dev/null || true
    wait "$RIVULET_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

cd "$ROOT"
if [[ "$MODE" == "start" ]]; then
  npm run start:next
else
  npm run dev:next
fi
