# REDGLASS Cinema

A dark red-glass movie-discovery website built with Next.js.

## Current playback behaviour

- Search uses TMDB for movie metadata and the Internet Archive for its catalogue.
- Watch Now first checks for a matching Internet Archive item with a compatible playable video file and recognized public-domain / Creative Commons metadata.
- If no archive match exists and a YouTube Data API key is configured, it looks for a long-form, embeddable Creative Commons upload and re-checks YouTube's current embed and license flags.
- Otherwise, the app shows regional provider availability and an official provider link when TMDB has one.

This repository does **not** currently have a universal licensed movie-streaming feed. Movie metadata and availability APIs do not return the protected video streams from Netflix, Prime Video, or other subscription services. Direct playback of commercial titles requires a distribution agreement or a provider-authorized playback integration. Do not treat a movie ID as a video URL.

## Run locally

- Node.js 20.9 or newer (required by Next.js 16)
- Install dependencies: `npm install`
- Copy `.env.example` to `.env.local`
- Add a TMDB API Read Access Token for the broad catalogue and regional provider availability.
- Add a YouTube Data API v3 key to enable the optional Creative Commons embed lookup.
- Start: `npm run dev`
- Build: `npm run build`

Without a TMDB token, the app can still search the Internet Archive.

## Environment

`TMDB_READ_ACCESS_TOKEN` — server-only TMDB API Read Access Token. Never prefix this with `NEXT_PUBLIC_`.

`YOUTUBE_API_KEY` — server-only YouTube Data API v3 key.

`YOUTUBE_TRUSTED_CHANNEL_IDS` — optional comma-separated allowlist of YouTube channel IDs.

`STREAMING_REGION` — two-letter country code for provider availability. Defaults to `IT`.

## API routes

- `GET /api/search?q=...` — combines TMDB movie discovery with Internet Archive search.
- `GET /api/watch?id=tmdb:123` — checks archive playback, then the optional YouTube embed lookup, then provider availability.
- `GET /api/watch?id=archive:identifier` — checks an Internet Archive item before returning its playable file.

## Data providers

- TMDB for movie metadata and regional watch-provider listings.
- Internet Archive for open-license/public-domain catalogue discovery and file metadata.
- YouTube Data API for optional embeddable Creative Commons upload lookup.

## Playback partner integration

To add direct playback for commercial movies, connect a distributor that can contractually provide REDGLASS with a catalogue and a playback API (for example, authenticated HLS/DASH manifests plus any required DRM licence tokens). The integration must return per-title playback entitlements and a stream URL or provider player token. A free title-availability API alone is not sufficient.
