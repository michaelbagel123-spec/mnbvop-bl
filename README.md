# ALFAMVIES

A dark, responsive streaming-discovery experience with iOS-inspired liquid-glass surfaces and an immediate title-card-to-player flow.

## Main experience

1. Choose Movies, Series, Anime or Cartoons.
2. Search the title.
3. Select its poster/card. ALFAMVIES immediately opens the player and attempts playback.
4. Direct video sources autoplay muted where browser autoplay rules require it; the viewer can enable sound in the player.

There is no second Watch Now button between a title selection and the playback attempt.

## Catalogue and source integrations

- **TMDB** — optional movie / TV metadata search and regional provider availability.
- **Cinemeta** — no-key movie and series metadata search fallback.
- **Internet Archive** — search and metadata verification for public-domain / compatible Creative Commons movie files.
- **YouTube Data API** — optional lookup for long-form, embeddable Creative Commons videos, played in YouTube's official player.
- **Vimeo OTT** — optional connected-account catalogue for public, uploaded videos, played in Vimeo's official player.

Anime and cartoon categories use animation genre and Japanese-origin metadata where those fields are available from the source catalogues. Catalogue coverage depends on the connected metadata source and its returned classifications.

## Direct playback and limitations

A title is only marked as a known playable source when the search result comes from a connected playable catalogue (currently verified Internet Archive or public Vimeo OTT item). Other catalogue results are checked when the viewer selects them.

For a movie, the resolver checks title/year-matched, rights-verified Internet Archive files, eligible YouTube Creative Commons uploads, and connected Vimeo OTT public videos. For verified Internet Archive files, ALFAMVIES registers the exact HTTPS media URL with Rivulet and serves its HLS output through a same-origin route. HLS.js plays that output in Chromium/Firefox; browsers with native HLS use their native player. If Rivulet is unavailable or HLS playback fails, the player falls back to the original verified media file. Rivulet sessions are deleted when the player closes and also expire server-side.

For series, ALFAMVIES does not mistake a trailer, clip, or arbitrary episode for a complete show. A contracted season/episode playback catalogue is required for direct TV playback.

If no direct in-player source exists, the player shows that status and, when available, official regional provider options. It does not claim that a metadata record is a stream.

**Commercial studio movies and series are not universally playable from an IMDb/TMDB ID.** Major streaming services protect streams behind their own apps, subscriptions, playback tokens and DRM. A metadata or availability API does not provide playback rights. To play those titles inside ALFAMVIES, the operator must connect a rights-holder/distributor that supplies an authorized catalogue, per-title playback entitlement, territory checks, and an authorized player session or HLS/DASH source.

## Run locally

- Node.js 20.9 or newer
- `npm install`
- `npm run dev`

On Linux Mint, the launcher automatically downloads the pinned Rivulet Engine release into your user cache and starts it on loopback. It also installs FFmpeg/ffprobe with apt when they are missing (sudo permission is required for that one-time system-package install). The engine is not exposed to the LAN. No Comet, MediaFusion, TMDB or streaming-provider account is required for the open-media playback path.

For a deployed server, run Rivulet beside the Next.js app and set `RIVULET_BASE_URL` if it is not listening at `http://127.0.0.1:11470`. Keep Rivulet bound to loopback or a private server network; its engine API is designed as a trusted local service, not a public unauthenticated endpoint.

Verify with:

```bash
npm run typecheck
npm run build
npm run smoke
```

## Environment

- `TMDB_READ_ACCESS_TOKEN` — server-only TMDB API Read Access Token.
- `VIMEO_OTT_API_KEY` — server-only Vimeo OTT API key for the account's public catalogue.
- `YOUTUBE_API_KEY` — server-only YouTube Data API v3 key.
- `YOUTUBE_TRUSTED_CHANNEL_IDS` — optional comma-separated YouTube channel ID allowlist.
- `STREAMING_REGION` — two-letter country code for provider availability; defaults to `IT`.
- `RIVULET_BASE_URL` — optional private/loopback Rivulet URL; defaults to `http://127.0.0.1:11470`.

## API routes

- `GET /api/search?q=...&type=movie`
- `GET /api/search?q=...&type=series`
- `GET /api/search?q=...&type=anime`
- `GET /api/search?q=...&type=cartoon`
- `GET /api/watch?id=...` — resolves the selected title to an authorized in-player source or official provider availability.
