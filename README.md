# ALFAMVIES

ALFAMVIES is a multi-category entertainment discovery and playback application. It has one search experience, a common provider contract, a provider readiness directory and a single in-page player experience. Providers are enabled only when their catalogue access and playback path are actually configured.

## Entertainment categories

The product architecture covers:

- Movies
- TV series
- Anime
- Cartoons
- Documentaries
- Live TV
- Sports
- Music videos and concerts
- Games

The homepage's **Entertainment, all in one place** panel reports the difference between integrated playback, metadata-only discovery, a supplier that still needs configuration, and a category that needs a content-rights partner. The new `GET /api/providers` endpoint returns the same machine-readable coverage and provider directory.

## Provider architecture

Adapters implement a shared contract in `lib/streaming/contracts.ts`. The current registry lives in `lib/streaming/registry.ts`; individual adapters are in `lib/streaming/adapters/`. Search returns normalized catalogue items. Playback resolution returns a typed delivery (direct file, HLS, DASH or embed) only when an enabled adapter can resolve the selected item.

### Integrated or configurable sources

- **Wikimedia Commons** — keyless discovery and direct MP4/WebM playback for files whose Commons metadata declares CC BY 3.0/4.0, CC BY-SA 3.0/4.0 or CC0 and supplies creator attribution. ALFAMVIES excludes items with YouTube or Internet Archive credit/source evidence. A Commons metadata declaration is not an independent legal opinion; review individual licences before commercial use.
- **Vimeo OTT** — optional adapter for an operator-owned or explicitly authorised public catalogue. It requires the server-side `VIMEO_OTT_API_KEY`; it does not search arbitrary Vimeo accounts.
- **TMDB and Cinemeta** — metadata and discovery only. They do not provide video files or grant playback rights.

### Supplier integrations prepared, but not connected

- **SoFast** and **FAST Channels TV** are commercial VOD/FAST supplier candidates. They are listed as partner-required, not working ALFAMVIES sources. A signed agreement, territory entitlements and a supplier feed/API are still needed.
- **Sports** needs event/competition rights and an authorised live/replay feed.
- **Music** needs label, publisher, performer and territory permissions.
- **Games** needs a game publisher/distribution or cloud-gaming integration.
- **Live TV** needs authorised channel feeds, territory rights and schedule/EPG data.

### Vidy / 1Flow review status

Vidy publishes iframe routes for movies, TV and anime using TMDB/AniList identifiers. ALFAMVIES lists it as **review-required**, not enabled. The public embed documentation does not establish that its streams are rights-cleared for ALFAMVIES, that commercial third-party use is permitted, or that the service supplies live TV, sports, music or games. It must not be promoted to an active playback source until these items are verified in writing.

## Playback truthfulness

A metadata result is not a playable stream. A TMDB regional watch-provider listing is not permission or a video URL for ALFAMVIES. Cards are marked in-player only when a registered adapter returns a resolvable media item. Unsupported categories return an explicit provider-status message rather than fake Play buttons.

A universal commercial service needs multiple content agreements. Rights, territories, delivery manifests, DRM requirements, provider credentials and technical terms are controlled by each rights holder/distributor. This code supplies the integration framework; it cannot manufacture catalogue rights or provider access.

## Excluded

ALFAMVIES does not use YouTube playback, Internet Archive, Jellyfin or Streambert's unofficial third-party hoster/anime scraping sources.

## Configuration

- Node.js 20.9 or newer.
- `TMDB_API_KEY` or `TMDB_READ_ACCESS_TOKEN` is optional for broader metadata discovery. Review TMDB's current API terms before commercial use.
- `VIMEO_OTT_API_KEY` is optional and should only be supplied for an account/catalogue the operator owns or is authorised to use.
- `STREAMING_REGION` defaults to `IT`.

Keep credentials server-side. No credential is hard-coded into the repository.

## Development and verification

- `npm run dev` — local development
- `npm run typecheck` — TypeScript checks
- `npm run build` — production build
- `npm run smoke` — HTTP smoke tests (requires a completed production build)

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Commons media retains the creator attribution and licence details returned by Commons; follow each file's licence terms.
