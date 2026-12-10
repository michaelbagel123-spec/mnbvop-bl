# ALFAMVIES Audio Media Service

A small Docker service that applies the useful FamilyFlix architecture (FFprobe detection plus FFmpeg track selection) and returns a standards-based HLS master playlist for ALFAMVIES' existing HLS.js player.

It accepts **uploaded media files** and creates a video playlist plus one separate audio playlist per track. HLS.js then discovers the language options from `#EXT-X-MEDIA` and the existing ALFAMVIES Dub menu can switch between them.

## Requirements

- A Linux host or VPS with Docker Compose and persistent disk.
- A public HTTPS hostname for the service.
- A long random API token shared with the Vercel server environment.
- Video files uploaded by the operator.

This is a separate media-processing service; it cannot run as a Vercel serverless function because FFmpeg jobs and generated media need persistent storage.

## Run it

Copy `.env.example` to `.env`, set `AUDIO_MEDIA_API_TOKEN` to a long random secret, and set `ALFAMVIES_ORIGIN` to the public ALFAMVIES origin.

Then run:

```bash
docker compose -f compose.yml up -d --build
```

Check:

```bash
curl https://YOUR-AUDIO-HOST/healthz
```

Keep the service behind HTTPS. The import and playback metadata APIs require the shared bearer token. The generated `/media/...` HLS playlists and segments are public URLs; use a reverse proxy/CDN with access controls or signed URLs before placing private media on a public production site.

## Connect Vercel

Set these server-side environment variables in the ALFAMVIES Vercel project:

```env
AUDIO_MEDIA_SERVICE_URL=https://YOUR-AUDIO-HOST
AUDIO_MEDIA_SERVICE_PUBLIC_URL=https://YOUR-AUDIO-HOST
AUDIO_MEDIA_SERVICE_TOKEN=THE_SAME_LONG_RANDOM_SECRET
```

Redeploy the **preview branch** to activate the connection. Do not expose the token as a `NEXT_PUBLIC_*` variable.

## Import a movie

The import API stores the original file and prepares HLS. It rejects an import if the TMDB ID already exists; this prevents accidental replacement.

```bash
curl -X POST \
  -H "Authorization: Bearer THE_SAME_LONG_RANDOM_SECRET" \
  -F "title=Example Movie" \
  -F "year=2026" \
  -F "overview=Optional description" \
  -F "file=@/path/to/video.mkv" \
  https://YOUR-AUDIO-HOST/v1/admin/titles/movie/12345
```

For a TV episode, provide the season and episode:

```bash
curl -X POST \
  -H "Authorization: Bearer THE_SAME_LONG_RANDOM_SECRET" \
  -F "title=Example Series" \
  -F "year=2026" \
  -F "season=1" \
  -F "episode=1" \
  -F "file=@/path/to/episode.mkv" \
  https://YOUR-AUDIO-HOST/v1/admin/titles/tv/67890
```

When ALFAMVIES opens the matching TMDB title, it checks this service first. For TV the season/episode picker requests the corresponding imported episode. If no item exists, the existing playback resolution path continues.

## Supported input

MP4, M4V, MKV, MOV, WebM, AVI, MPEG and transport stream files. FFmpeg normalizes picture to H.264 and each audio track to AAC for broad browser compatibility. The service preserves track order, language tags, titles and the default-track flag. Unknown language tags are labelled generically rather than guessed.

## API

- `GET /healthz`
- `POST /v1/admin/titles/{movie|tv}/{tmdb_id}` — multipart upload, bearer token required.
- `GET /v1/titles/{movie|tv}/{tmdb_id}/playback?season=1&episode=1` — bearer token required; returns the HLS master path and detected audio tracks.
- `GET /media/{movie|tv}/...` — generated HLS playlists and segments.

## Important limits

- This service processes an uploaded file; it does not locate, download or scrape films from third-party hosters.
- It cannot inspect or control a cross-origin iframe player.
- It does not invent missing dubs. It exposes tracks present in the uploaded file. A separate dubbing engine can later create additional tracks, which can then be imported as an updated media asset.
- The API stores one media file per movie, or one file per TV season/episode. Re-import is intentionally rejected; a future admin workflow can add safe replace/delete operations.
- Public HLS URLs are not DRM-protected. Configure private storage, signed URLs and rate limiting before using it for confidential media.
