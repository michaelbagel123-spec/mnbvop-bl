# ALFAMVIES

ALFAMVIES is a multi-category entertainment discovery and playback application. It has one search experience, a common provider contract, a provider readiness directory and a single in-page player experience. Providers are enabled only when their catalogue access and playback path are actually configured.

## MANGO multilingual movie and TV playback

The watch resolver includes an AniFlow multi-audio fallback for exact TMDB movie IDs and exact TV season/episode IDs. It inspects source HLS renditions and uses one of two real playback paths:

- **One HLS master with multiple audio renditions:** the existing ALFAMVIES HLS.js player reads the manifest and switches its actual audio track.
- **Separate language-labelled HLS streams:** the resolver exposes them as MANGO audio variants, and selecting a language switches to that actual stream while preserving the playback position.

The integration does not create audio, use subtitles as dubs, or turn MyDubList metadata into a playable track. If no usable HLS source is returned, the normal ALFAMVIES provider chain remains available.

The default resolver URL is `https://api.aniflow.cc`; set `ALFAMVIES_ANIFLOW_API_URL` to an HTTPS URL to use a self-hosted instance. The upstream project's own documentation notes that some sources are blocked or rate-limited from datacenter hosting, so availability must be tested from the deployed ALFAMVIES environment. A working stream does not establish distribution rights; upstream media rights are not verified by this integration.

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

## Multilingual HLS media backend

ALFAMVIES keeps its existing HLS.js player and now has an optional companion service under `services/audio-media/`. The service follows the useful FamilyFlix pattern (FFprobe discovers every embedded audio stream; FFmpeg emits one HLS audio rendition per track) and is called by `GET /api/watch` before the other configured playback adapters.

When a matching title is imported, the viewer gets the same ALFAMVIES player and Dub menu. HLS.js reads the service's `#EXT-X-MEDIA` entries, lists the available languages, applies the viewer's saved preference and switches the selected rendition. TV season/episode controls request the corresponding imported episode.

The service is not a Vercel function. It needs a Docker host, FFmpeg, persistent storage, a public HTTPS media URL and the same server-only bearer token configured in Vercel. See [the service setup and API guide](services/audio-media/README.md). Configure `AUDIO_MEDIA_SERVICE_URL`, `AUDIO_MEDIA_SERVICE_PUBLIC_URL` and `AUDIO_MEDIA_SERVICE_TOKEN` in the Vercel preview environment.

The service processes uploaded media; it does not fetch titles from TMDB or create missing dubs. A title not in the media library continues through the existing provider path. Third-party iframe players remain outside ALFAMVIES' audio controls.

## Provider architecture

Adapters implement a shared contract in `lib/streaming/contracts.ts`. The current registry lives in `lib/streaming/registry.ts`; individual adapters are in `lib/streaming/adapters/`. Search returns normalized catalogue items. Playback resolution returns a typed delivery (direct file, HLS, DASH or embed) only when an enabled adapter can resolve the selected item.

### Integrated or configurable sources

- **Wikimedia Commons** — keyless discovery and direct MP4/WebM playback for files whose Commons metadata declares CC BY 3.0/4.0, CC BY-SA 3.0/4.0 or CC0 and supplies creator attribution. ALFAMVIES excludes items with YouTube or Internet Archive credit/source evidence. A Commons metadata declaration is not an independent legal opinion; review individual licences before commercial use.
- **Vimeo OTT** — optional adapter for an operator-owned or explicitly authorised public catalogue. It requires the server-side `VIMEO_OTT_API_KEY`; it does not search arbitrary Vimeo accounts.
- **TMDB and Cinemeta** — metadata and discovery only. They do not provide video files or grant playback rights.

### Authorised commercial partner-feed adapter

The optional `partner-feed` adapter is ready for a supplier-provided JSON feed after ALFAMVIES has a distribution agreement and credentials. It supports MP4/WebM files and HLS playlists for movies, series, anime, cartoons, documentaries, live TV and authorised sports events. It does not scrape unofficial hosts or infer playable streams from metadata.

The feed must use schema version `1` and identify its supplier as `sofast` or `fast-channels-tv`. Each item supplies an ID, category, media type, title, playback URL and MIME type, a supplier reference URL, and rights evidence (an entitlement reference, territories, `operatorApproved: true`, and optional start/end dates). The operator must set `operatorApproved` only after independently reviewing the underlying agreement and title/event entitlement. Items without current rights for `STREAMING_REGION` are filtered out. Feed, media, poster and reference URLs must use HTTPS and an exact host listed in `ALFAMVIES_PARTNER_ALLOWED_HOSTS`. The feed requires a server-side bearer token. HLS delivery also requires supplier CORS permission for manifests and media segments. Encrypted HLS/DRM licence-server flows, DASH and arbitrary iframe embeds are intentionally not enabled by this generic adapter.

A supplier can also provide an optional `playback.audioVariants` array to expose a genuine language picker. Include one entry for each language-specific video stream (not just a label), and make exactly one entry the default. The default entry's URL, delivery type and MIME type must exactly match the main `playback` object. Every URL is checked against the same HTTPS host allowlist. Example:

```json
{
  "playback": {
    "delivery": "hls",
    "url": "https://media.example.org/movie-en/master.m3u8",
    "mimeType": "application/vnd.apple.mpegurl",
    "audioVariants": [
      {
        "language": "en",
        "label": "English",
        "delivery": "hls",
        "url": "https://media.example.org/movie-en/master.m3u8",
        "mimeType": "application/vnd.apple.mpegurl",
        "default": true
      },
      {
        "language": "it",
        "label": "Italiano",
        "delivery": "hls",
        "url": "https://media.example.org/movie-it/master.m3u8",
        "mimeType": "application/vnd.apple.mpegurl",
        "default": false
      },
      {
        "language": "de",
        "label": "Deutsch",
        "delivery": "hls",
        "url": "https://media.example.org/movie-de/master.m3u8",
        "mimeType": "application/vnd.apple.mpegurl",
        "default": false
      }
    ]
  }
}
```

When the viewer selects a language, ALFAMVIES changes to that actual media stream and attempts to preserve the playback position. The menu is populated from validated manifest tracks or these supplier-provided streams only. A third-party iframe that provides no documented audio-track API or authorised per-language URLs cannot be controlled by the parent site, so it will not be given fake language choices.

Configure `ALFAMVIES_PARTNER_PROVIDER_ID`, `ALFAMVIES_PARTNER_FEED_URL`, `ALFAMVIES_PARTNER_FEED_TOKEN` and `ALFAMVIES_PARTNER_ALLOWED_HOSTS` only after a supplier provides them. The adapter also requires `ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED=true`, which the operator must set only after reviewing the contract and item/event entitlement schedule. Each feed entry must also include `rights.operatorApproved: true`. A populated environment is labelled **feed set — verify**, not fully integrated. Returned titles still need rights review and an actual in-player test before public launch. No supplier credential or agreement is included in this repository.

### Supplier integrations prepared, but not connected

- **SoFast** and **FAST Channels TV** remain commercial VOD/FAST candidates. Neither has issued an ALFAMVIES agreement, content entitlement or technical feed yet.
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
- The four `ALFAMVIES_PARTNER_*` values are optional and should only be supplied by an authorised VOD/FAST supplier after a distribution agreement.
- `STREAMING_REGION` defaults to `IT`.

Keep credentials server-side. No credential is hard-coded into the repository.

## Development and verification

- `npm run dev` — local development
- `npm run typecheck` — TypeScript checks
- `npm run build` — production build
- `npm run smoke` — HTTP smoke tests (requires a completed production build)

## Attribution

The TMDB attribution notice and approved logo are presented on the in-app `/credits` page rather than in the global homepage footer, following TMDB's API attribution guidance. Commons media retains the creator attribution and licence details returned by Commons; follow each file's licence terms.
