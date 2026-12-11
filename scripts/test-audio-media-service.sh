#!/usr/bin/env bash
set -euo pipefail

IMAGE="alfamvies-audio-media-ci"
CONTAINER="alfamvies-audio-media-ci"
TOKEN="alfamvies-ci-audio-token"
BASE="http://127.0.0.1:18080"
TMP_DIR="$(mktemp -d)"
VOLUME="alfamvies-audio-media-ci-data"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker volume rm "$VOLUME" >/dev/null 2>&1 || true
  docker rmi -f "$IMAGE" >/dev/null 2>&1 || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

docker build -t "$IMAGE" services/audio-media
docker volume create "$VOLUME" >/dev/null
docker run -d --name "$CONTAINER" -p 18080:8080 \
  -e AUDIO_MEDIA_API_TOKEN="$TOKEN" \
  -e ALFAMVIES_ORIGIN="http://127.0.0.1:3000" \
  -e MEDIA_ROOT=/data \
  -v "$VOLUME:/data" "$IMAGE" >/dev/null

for attempt in $(seq 1 40); do
  if curl -fsS "$BASE/healthz" >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS "$BASE/healthz" | grep -q '"ok":true'

# Create a tiny local fixture with two embedded audio streams and ISO-639-2 tags.
ffmpeg -hide_banner -loglevel error -y \
  -f lavfi -i "color=c=black:s=320x240:r=25:d=4" \
  -f lavfi -i "sine=frequency=440:sample_rate=48000:duration=4" \
  -f lavfi -i "sine=frequency=880:sample_rate=48000:duration=4" \
  -map 0:v:0 -map 1:a:0 -map 2:a:0 \
  -metadata:s:a:0 language=eng -metadata:s:a:1 language=ita \
  -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -shortest \
  "$TMP_DIR/dual-audio.mkv"

IMPORT_URL="$BASE/v1/admin/titles/movie/12345"
IMPORT_STATUS="$(curl -sS -o "$TMP_DIR/unauthorized.json" -w '%{http_code}' \
  -F "title=CI Dual Audio Fixture" -F "file=@$TMP_DIR/dual-audio.mkv" "$IMPORT_URL")"
test "$IMPORT_STATUS" = "401"

curl -fsS -X POST -H "Authorization: Bearer $TOKEN" \
  -F "title=CI Dual Audio Fixture" -F "year=2026" \
  -F "overview=Temporary CI test media" \
  -F "file=@$TMP_DIR/dual-audio.mkv" \
  "$IMPORT_URL" > "$TMP_DIR/import.json"

curl -fsS -H "Authorization: Bearer $TOKEN" \
  "$BASE/v1/titles/movie/12345/playback" > "$TMP_DIR/playback.json"

python - "$TMP_DIR/playback.json" <<'PY'
import json, sys
data = json.load(open(sys.argv[1], encoding="utf-8"))
tracks = data.get("audioTracks", [])
assert len(tracks) == 2, tracks
assert [track["language"] for track in tracks] == ["English", "Italian"], tracks
assert data["masterPath"] == "/media/movie/12345/movie/master.m3u8", data
print("PASS: FFprobe detected English and Italian audio tracks")
PY

curl -fsS "$BASE/media/movie/12345/movie/master.m3u8" > "$TMP_DIR/master.m3u8"
test "$(grep -c '^#EXT-X-MEDIA:TYPE=AUDIO' "$TMP_DIR/master.m3u8")" = "2"
grep -q 'LANGUAGE="en"' "$TMP_DIR/master.m3u8"
grep -q 'LANGUAGE="it"' "$TMP_DIR/master.m3u8"
grep -q 'AUDIO="audio"' "$TMP_DIR/master.m3u8"

for playlist in video.m3u8 audio-0.m3u8 audio-1.m3u8; do
  curl -fsS "$BASE/media/movie/12345/movie/$playlist" > "$TMP_DIR/$playlist"
  segment="$(grep -v '^#' "$TMP_DIR/$playlist" | head -n 1)"
  test -n "$segment"
  curl -fsS "$BASE/media/movie/12345/movie/$segment" -o /dev/null
done

echo "PASS: HLS master playlist advertises both languages"
echo "PASS: video and both audio rendition playlists serve playable segments"
