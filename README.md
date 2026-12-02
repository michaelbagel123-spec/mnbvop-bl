# REDGLASS Cinema

A dark red-glass movie-discovery website built with Next.js.

## Movie catalogue

REDGLASS searches several metadata catalogues:

- **Cinemeta** provides no-key IMDb-keyed movie search and metadata, used as the broad catalogue fallback.
- **TMDB** adds a second movie metadata source and regional subscription / free / rental provider availability when a TMDB read access token is configured.
- **Internet Archive** contributes public-domain / compatible Creative Commons movie items with playable files.
- **Vimeo OTT** optionally contributes titles from a connected account's public, uploaded video catalogue.

Cinemeta is a Stremio metadata addon, not a video host or playback entitlement service. Its public endpoint is app infrastructure without a commercial support contract; validate its response shape and tolerate downtime.

## Watch Now and direct playback

Watch Now checks these in-player sources:

1. Internet Archive items after checking the rights metadata and actual playable file.
2. YouTube long-form videos only when the Data API currently reports the upload as embeddable and Creative Commons.
3. Public, uploaded Vimeo OTT videos from the account configured in REDGLASS, embedded through Vimeo's official player.

If no direct playback source matches, REDGLASS returns regional provider availability from TMDB when configured. Movie metadata and availability are not the video stream itself.

**Commercial studio movies are not universally playable from a TMDB or IMDb identifier.** Netflix, Prime Video and similar services protect streams behind their own apps, subscriptions, playback tokens and DRM. A TMDB ID does not grant another website the right or technical ability to play their video. Direct commercial playback requires a distributor or rights-holder that supplies REDGLASS an authorized player session or stream, title catalogue, and territorial entitlements.

## Run locally

- Node.js 20.9 or newer (required by Next.js 16)
- Install dependencies: `npm install`
- Copy `.env.example` to `.env.local`
- Add the optional provider keys below.
- Start: `npm run dev`
- Build: `npm run build`
- Verify: `npm run typecheck && npm run build && npm run smoke`

## Environment

`TMDB_READ_ACCESS_TOKEN` — server-only TMDB API Read Access Token. Enables additional movie metadata and regional provider availability.

`VIMEO_OTT_API_KEY` — server-only API key from the Vimeo OTT CMS. REDGLASS searches only videos from this account that are uploaded, marked public, and available in the configured region. Playback uses Vimeo's official embed player. Vimeo OTT API keys must stay on the server.

`YOUTUBE_API_KEY` — server-only YouTube Data API v3 key.

`YOUTUBE_TRUSTED_CHANNEL_IDS` — optional comma-separated allowlist of YouTube channel IDs.

`STREAMING_REGION` — two-letter country code for provider availability. Defaults to `IT`.

## API routes

- `GET /api/search?q=...` — combines TMDB, Cinemeta, Internet Archive and configured Vimeo OTT public catalogue results.
- `GET /api/watch?id=tmdb:123` — checks direct sources and provider availability for a TMDB movie.
- `GET /api/watch?id=cinemeta:tt1234567` — resolves a no-key Cinemeta movie result to available direct sources / regional provider options.
- `GET /api/watch?id=vimeo:123` — verifies the connected Vimeo OTT video is currently public and uploaded, then returns its official embed.
- `GET /api/watch?id=archive:identifier` — verifies an Internet Archive item before returning its playable file.

## Data providers

- TMDB for movie metadata and regional watch-provider listings.
- Cinemeta (Stremio) for no-key IMDb-keyed movie metadata and search.
- Internet Archive for public-domain / open-license catalogue discovery and file metadata.
- YouTube Data API for optional embeddable Creative Commons upload lookup.
- Vimeo OTT for public videos in the account connected by the site owner.

## Remaining integration requirement

To play commercial titles from a major studio catalogue, REDGLASS still needs a distribution partner that gives the site a contracted catalogue, per-title playback entitlements, region restrictions and an authorized player session / HLS or DASH stream. Availability APIs and third-party stream aggregators are not substitutes for that playback agreement or entitlement system.
