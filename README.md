# ALFAMVIES

A dark, responsive movie and series discovery experience with direct in-player playback where a source can be checked.

## What plays inside ALFAMVIES

- **Wikimedia Commons video files** — keyless search of Commons-hosted MP4 and WebM files. ALFAMVIES only accepts files whose metadata declares CC BY 3.0/4.0, CC BY-SA 3.0/4.0 or CC0; it requires creator/credit information, a Creative Commons licence URL and a direct Wikimedia upload URL.
- **Vimeo OTT** — optional connected public catalogue. This requires an operator-owned Vimeo OTT API key and only finds public, uploaded videos.
- **HTML5 / HLS player** — existing ALFAMVIES playback engine. Commons MP4/WebM files play directly in the page; the app does not use a third-party player frame for those files.

Commons records are filtered out when their credit or category metadata points to YouTube or Internet Archive, when the item is marked as needing licence review, when its source URL is not Wikimedia-hosted, or when the file is a trailer, clip, excerpt or preview. Licence and creator attribution are shown in the player.

**Important limitations:** Commons is a community media repository, not a mainstream studio catalogue. Search may return short films, independent films, animation, education and documentary videos; it will not reliably provide current commercial movies, full TV seasons or mainstream anime. A Commons licence declaration is metadata supplied by the uploader and is not an independent legal opinion. Review the individual file record and its licence before commercial use.

## Catalogue discovery

- **TMDB** — broad movie/TV metadata, posters, discovery shelves and regional provider listings.
- **Cinemeta** — no-key metadata fallback for movie and series searches.
- **Wikimedia Commons** — direct video source for results passing the open-licence checks.
- **Vimeo OTT** — optional public-content search when connected.

TMDB is a metadata provider, not a movie-stream source. A watch-provider listing does not grant ALFAMVIES access to that service's video. The free TMDB developer API terms cover non-commercial use with the required attribution; commercial use requires a separate licence from TMDB. Check current terms before commercial operation.

## Excluded integrations

ALFAMVIES does not use YouTube playback, Internet Archive media, Jellyfin, or Streambert's third-party hoster/anime scraping sources. Streambert was inspected as a reference only; its own README describes hoster/aggregator streams and AllManga scraping. Its bundled HLS.js version is older than the one already used by ALFAMVIES.

## Configuration

The Commons source requires no API key or user setup. TMDB credentials are optional for the metadata experience; without them, Cinemeta supplies the homepage fallback. Vimeo OTT is optional and should only be configured by an operator who owns or is authorized to access that catalogue.

Copy `.env.example` to `.env.local` only when configuring optional services. Keep credentials server-side.

## Development

- `npm run dev` — local development
- `npm run typecheck` — TypeScript checks
- `npm run build` — production build
- `npm run smoke` — HTTP smoke tests (requires a completed production build)

## Attribution

This product uses the TMDB API but is not endorsed or certified by TMDB. Wikimedia Commons media retains the creator attribution and licence details returned by Commons; follow each file's licence terms.
