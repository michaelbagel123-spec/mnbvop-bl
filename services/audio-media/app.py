from __future__ import annotations

import asyncio
import json
import mimetypes
import os
import re
import secrets
import shutil
import subprocess
import uuid
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

MediaType = Literal["movie", "tv"]
ROOT = Path(os.getenv("MEDIA_ROOT", "/data")).resolve()
MEDIA_ROOT = ROOT / "media"
ORIGINAL_ROOT = ROOT / "original"
CATALOG_ROOT = ROOT / "catalog"
INCOMING_ROOT = ROOT / "incoming"
WORK_ROOT = ROOT / "work"
MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024 * 1024)))
ALLOWED_EXTENSIONS = {".mp4", ".m4v", ".mkv", ".mov", ".webm", ".avi", ".ts", ".mpeg", ".mpg"}
LANGUAGES = {
    "ar": "Arabic", "de": "German", "en": "English", "es": "Spanish",
    "fr": "French", "hi": "Hindi", "it": "Italian", "ja": "Japanese",
    "ko": "Korean", "nl": "Dutch", "pl": "Polish", "pt": "Portuguese",
    "ru": "Russian", "tr": "Turkish", "uk": "Ukrainian", "zh": "Chinese",
}
LANGUAGE_ALIASES = {
    "ara": "ar", "deu": "de", "ger": "de", "eng": "en", "spa": "es",
    "fra": "fr", "fre": "fr", "hin": "hi", "ita": "it", "jpn": "ja",
    "kor": "ko", "nld": "nl", "dut": "nl", "pol": "pl", "por": "pt",
    "rus": "ru", "tur": "tr", "ukr": "uk", "zho": "zh", "chi": "zh",
}

for folder in (MEDIA_ROOT, ORIGINAL_ROOT, CATALOG_ROOT, INCOMING_ROOT, WORK_ROOT):
    folder.mkdir(parents=True, exist_ok=True)

origins = [item.strip() for item in os.getenv("ALFAMVIES_ORIGIN", "*").split(",") if item.strip()]
app = FastAPI(title="ALFAMVIES Audio Media Service", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Range"],
    expose_headers=["Content-Length", "Content-Range", "Accept-Ranges"],
)


def safe_id(value: str) -> str:
    if not re.fullmatch(r"[1-9][0-9]{0,11}", value):
        raise HTTPException(status_code=400, detail="tmdb_id must be a positive numeric TMDB ID")
    return value


def episode_key(media_type: MediaType, season: int, episode: int) -> str:
    if media_type == "movie":
        return "movie"
    if not 1 <= season <= 9999 or not 1 <= episode <= 9999:
        raise HTTPException(status_code=400, detail="Season and episode must be positive integers")
    return f"s{season:02d}e{episode:02d}"


def catalog_file(media_type: MediaType, tmdb_id: str, key: str) -> Path:
    return CATALOG_ROOT / media_type / tmdb_id / f"{key}.json"


def media_folder(media_type: MediaType, tmdb_id: str, key: str) -> Path:
    return MEDIA_ROOT / media_type / tmdb_id / key


def require_token(authorization: str | None) -> None:
    expected = os.getenv("AUDIO_MEDIA_API_TOKEN", "")
    if not expected:
        raise HTTPException(status_code=503, detail="Audio media service API token is not configured")
    supplied = authorization or ""
    if not secrets.compare_digest(supplied, f"Bearer {expected}"):
        raise HTTPException(status_code=401, detail="Invalid audio media service token")


def run_tool(args: list[str], timeout: int = 12 * 60 * 60) -> str:
    try:
        completed = subprocess.run(
            args,
            check=True,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return completed.stdout
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or "Media processing failed").strip()[-1800:]
        raise RuntimeError(detail) from exc
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"Media processing timed out after {timeout} seconds") from exc


def stream_language(raw: object) -> str | None:
    if not isinstance(raw, str):
        return None
    value = raw.strip().replace("_", "-").lower()
    if not value or value in {"und", "mul", "zxx", "mis"}:
        return None
    base = value.split("-", 1)[0]
    base = LANGUAGE_ALIASES.get(base, base)
    return LANGUAGES.get(base) or base.title()


def make_track_label(language: str | None, title: str | None, index: int) -> str:
    if language and title:
        return title if language.casefold() in title.casefold() else f"{language} · {title}"
    return language or title or f"Track {index + 1}"


def process_media(source: Path, output: Path) -> dict:
    probe_text = run_tool([
        "ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(source)
    ], timeout=120)
    probe = json.loads(probe_text)
    streams = probe.get("streams", [])
    video_streams = [
        stream for stream in streams
        if stream.get("codec_type") == "video"
        and not int((stream.get("disposition") or {}).get("attached_pic", 0))
    ]
    if not video_streams:
        raise RuntimeError("The uploaded file does not contain a video stream")

    video = video_streams[0]
    audio_streams = [stream for stream in streams if stream.get("codec_type") == "audio"]
    output.mkdir(parents=True, exist_ok=False)

    video_playlist = output / "video.m3u8"
    run_tool([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
        "-map", f"0:{video['index']}", "-an",
        "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p",
        "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
        "-hls_flags", "independent_segments",
        "-hls_segment_filename", str(output / "video_%05d.ts"),
        str(video_playlist),
    ])

    tracks: list[dict] = []
    for index, stream in enumerate(audio_streams):
        raw_tags = stream.get("tags") or {}
        language = stream_language(raw_tags.get("language"))
        raw_title = raw_tags.get("title")
        title = raw_title.strip() if isinstance(raw_title, str) and raw_title.strip() else None
        tracks.append({
            "index": index,
            "streamIndex": int(stream["index"]),
            "language": language,
            "label": make_track_label(language, title, index),
            "title": title,
            "default": bool((stream.get("disposition") or {}).get("default", 0)),
        })
        playlist = output / f"audio-{index}.m3u8"
        run_tool([
            "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(source),
            "-map", f"0:{stream['index']}", "-vn",
            "-c:a", "aac", "-b:a", "160k", "-ac", "2",
            "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
            "-hls_flags", "independent_segments",
            "-hls_segment_filename", str(output / f"audio-{index}_%05d.ts"),
            str(playlist),
        ])

    # Keep duplicate language labels distinguishable in the player menu.
    for track in tracks:
        if sum(1 for other in tracks if other["label"] == track["label"]) > 1:
            track["label"] = f"{track['label']} · Track {track['index'] + 1}"

    default_index = next((track["index"] for track in tracks if track["default"]), 0)
    master_lines = ["#EXTM3U", "#EXT-X-VERSION:3"]
    if tracks:
        for track in tracks:
            is_default = "YES" if track["index"] == default_index else "NO"
            language_tag = next(
                (tag for tag, name in LANGUAGES.items() if name == track["language"]),
                "und",
            )
            master_lines.append(
                '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",'
                f'NAME="{track["label"].replace(chr(34), "")}",'
                f'LANGUAGE="{language_tag}",DEFAULT={is_default},AUTOSELECT=YES,'
                f'URI="audio-{track["index"]}.m3u8"'
            )
        master_lines.extend([
            '#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION='
            f'{int(video.get("width") or 1920)}x{int(video.get("height") or 1080)},AUDIO="audio"',
            "video.m3u8",
        ])
    else:
        master_lines.extend([
            '#EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION='
            f'{int(video.get("width") or 1920)}x{int(video.get("height") or 1080)}',
            "video.m3u8",
        ])
    (output / "master.m3u8").write_text("\n".join(master_lines) + "\n", encoding="utf-8")

    try:
        duration = float((probe.get("format") or {}).get("duration") or 0)
    except (TypeError, ValueError):
        duration = 0

    return {
        "durationSeconds": duration,
        "width": int(video.get("width") or 0),
        "height": int(video.get("height") or 0),
        "audioTracks": tracks,
    }


@app.get("/healthz")
def healthz():
    return {"ok": True, "ffmpeg": shutil.which("ffmpeg") is not None, "ffprobe": shutil.which("ffprobe") is not None}


@app.post("/v1/admin/titles/{media_type}/{tmdb_id}")
async def import_title(
    media_type: MediaType,
    tmdb_id: str,
    authorization: str | None = Header(default=None),
    title: str = Form(...),
    year: str = Form(default=""),
    overview: str = Form(default=""),
    season: int = Form(default=1),
    episode: int = Form(default=1),
    file: UploadFile = File(...),
):
    require_token(authorization)
    safe_id(tmdb_id)
    key = episode_key(media_type, season, episode)
    if not title.strip():
        raise HTTPException(status_code=400, detail="title is required")

    extension = Path(file.filename or "").suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Unsupported video file extension")

    catalog_path = catalog_file(media_type, tmdb_id, key)
    final_media = media_folder(media_type, tmdb_id, key)
    original_dir = ORIGINAL_ROOT / media_type / tmdb_id / key
    if catalog_path.exists() or final_media.exists():
        raise HTTPException(status_code=409, detail="This title or episode is already imported")

    upload_id = uuid.uuid4().hex
    incoming = INCOMING_ROOT / f"{upload_id}{extension}"
    work_dir = WORK_ROOT / upload_id
    staged_output = work_dir / "media"
    size = 0
    try:
        with incoming.open("wb") as output_file:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="Video exceeds the configured upload limit")
                output_file.write(chunk)
        if size == 0:
            raise HTTPException(status_code=400, detail="The uploaded video is empty")

        try:
            details = await asyncio.to_thread(process_media, incoming, staged_output)
        except RuntimeError as exc:
            raise HTTPException(status_code=422, detail=f"Could not process video: {str(exc)}") from exc

        final_media.parent.mkdir(parents=True, exist_ok=True)
        original_dir.mkdir(parents=True, exist_ok=True)
        catalog_path.parent.mkdir(parents=True, exist_ok=True)
        os.replace(staged_output, final_media)
        final_source = original_dir / f"source{extension}"
        os.replace(incoming, final_source)
        metadata = {
            "mediaType": media_type,
            "tmdbId": tmdb_id,
            "title": title.strip()[:240],
            "year": year.strip()[:8],
            "overview": overview.strip()[:2000],
            "season": season if media_type == "tv" else None,
            "episode": episode if media_type == "tv" else None,
            "masterPath": f"/media/{media_type}/{tmdb_id}/{key}/master.m3u8",
            **details,
        }
        catalog_path.write_text(json.dumps(metadata, ensure_ascii=False), encoding="utf-8")
        return {"ok": True, **metadata}
    finally:
        incoming.unlink(missing_ok=True)
        shutil.rmtree(work_dir, ignore_errors=True)
        await file.close()


@app.get("/v1/titles/{media_type}/{tmdb_id}/playback")
def get_playback(
    media_type: MediaType,
    tmdb_id: str,
    season: int = 1,
    episode: int = 1,
    authorization: str | None = Header(default=None),
):
    require_token(authorization)
    safe_id(tmdb_id)
    key = episode_key(media_type, season, episode)
    catalog_path = catalog_file(media_type, tmdb_id, key)
    if not catalog_path.is_file():
        raise HTTPException(status_code=404, detail="Title or episode is not in the audio media library")
    try:
        metadata = json.loads(catalog_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        raise HTTPException(status_code=500, detail="Imported title metadata is unavailable")
    return metadata


app.mount("/media", StaticFiles(directory=str(MEDIA_ROOT), check_dir=False), name="media")

# HLS playlists and segments are public URLs. Keep this service behind HTTPS and
# put a rate-limited reverse proxy/CDN in front of it before public launch.
