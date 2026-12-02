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

For a movie, the resolver checks title/year-matched, rights-verified Internet Archive files, eligible YouTube Creative Commons uploads, and connected Vimeo OTT public videos. For series, ALFAMVIES does not mistake a trailer, clip, or arbitrary episode for a complete show. A contracted season/episode playback catalogue is required for direct TV playback.

If no direct in-player source exists, the player shows that status and, when available, official regional provider options. It does not claim that a metadata record is a stream.

**Commercial studio movies and series are not universally playable from an IMDb/TMDB ID.** Major streaming services protect streams behind their own apps, subscriptions, playback tokens and DRM. A metadata or availability API does not provide playback rights. To play those titles inside ALFAMVIES, the operator must connect a rights-holder/distributor that supplies an authorized catalogue, per-title playback entitlement, territory checks, and an authorized player session or HLS/DASH source.

## Run locally

- Node.js 20.9 or newer
- `npm install`
- Copy `.env.example` to `.env.local`
- Add optional provider keys
- `npm run dev`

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

## API routes

- `GET /api/search?q=...&type=movie`
- `GET /api/search?q=...&type=series`
- `GET /api/search?q=...&type=anime`
- `GET /api/search?q=...&type=cartoon`
- `GET /api/watch?id=...` — resolves the selected title to an authorized in-player source or official provider availability.
