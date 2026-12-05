# ALFAMVIES

A dark, responsive streaming-discovery experience with an immediate title-card-to-player flow.

## Main experience

1. Search Movies, Series, Anime, Cartoons or Documentaries.
2. ALFAMVIES searches TMDB/Cinemeta metadata and, when configured, your Jellyfin library.
3. Results backed by your Jellyfin library are marked as in-player sources. Select a film to stream it in ALFAMVIES; select a series to choose an episode.
4. Direct playback uses the ALFAMVIES video player. The viewer can enable sound if browser autoplay starts muted.

## Catalogue discovery

- **TMDB** — broad movie/TV metadata, discovery shelves, artwork and regional watch-provider listings.
- **Cinemeta** — no-key metadata fallback for movie and series searches.
- **Jellyfin** — optional search of the operator's own Jellyfin library; movies and episodes play inside the ALFAMVIES player.
- **Vimeo OTT** — optional connected-account catalogue for public uploaded videos.
- **YouTube Data API** — optional lookup for embeddable Creative Commons videos, played in YouTube's official player.

TMDB is a metadata provider, not a source of movie streams or playback rights. A watch-provider listing does not grant ALFAMVIES access to another streaming service's video. The free TMDB developer API terms cover non-commercial use with the required attribution; commercial use requires a separate licence from TMDB. Check the current terms before operating ALFAMVIES commercially.

## Jellyfin playback

Set all three server-side variables:

- `JELLYFIN_SERVER_URL` — Jellyfin base URL reachable from the ALFAMVIES Next.js server. It may include a reverse-proxy path prefix.
- `JELLYFIN_API_KEY` — API key generated in the Jellyfin dashboard.
- `JELLYFIN_USER_ID` — the Jellyfin user whose library ALFAMVIES should search.

The Next.js server calls Jellyfin for library search and series episodes. Browser video requests go through `/api/jellyfin/proxy/*`, which adds the Jellyfin credentials server-side, proxies HLS playlists and media segments, and rewrites playlist URLs to same-origin ALFAMVIES routes. The API key is never sent as a browser-visible URL parameter or returned by the JSON endpoints.

Use HTTPS or a private VPN/reverse-proxy path for remote Jellyfin servers. Do not expose Jellyfin's raw server port directly to the public internet. The ALFAMVIES server must be able to reach the configured Jellyfin URL; a Jellyfin server running only on a developer's laptop is not reachable by a cloud-hosted ALFAMVIES deployment unless a secure network path is configured.

This connects **the media in the configured Jellyfin library**, not every TMDB title. A title in TMDB but absent from the Jellyfin library still has no Jellyfin stream. The operator must have the rights to host and stream the files in their library.

## TMDB setup and licensing

The TMDB API credentials are server-side only:

- `TMDB_API_KEY` — v3 API key.
- `TMDB_READ_ACCESS_TOKEN` — optional v4 API Read Access Token. If both are set, ALFAMVIES uses the bearer token.

Create credentials in your TMDB account settings under API. Do not commit credentials to Git. Configure them as environment secrets on the deployment platform.

TMDB states that its API is free for non-commercial use when attribution requirements are met. Projects whose primary purpose is revenue are classed as commercial and need a separate agreement. TMDB also requires its logo and the notice: “This product uses the TMDB API but is not endorsed or certified by TMDB.” Review the official FAQ and terms before any monetised launch.

## Playback limitations

- Jellyfin can play titles present in its connected library, subject to the server's codecs, transcoding capacity, network access and the user's permissions.
- TMDB/Cinemeta search results without a connected playable source still show an availability state, not a fake stream.
- A universal commercial catalogue needs separate content licences, territory entitlements, delivery assets and (where required) DRM from rights holders/distributors. TMDB does not provide those streams.

## Run locally

- Node.js 20.9 or newer
- `npm install`
- `npm run dev`

No API key is required for basic catalogue search or the homepage fallback; ALFAMVIES uses Cinemeta when TMDB is not configured. Add optional values from `.env.example` to `.env.local` only when connecting TMDB, your own Jellyfin server, Vimeo OTT, or the YouTube Data API.

Verify with:

```bash
npm run typecheck
npm run build
npm run smoke
```

## Deploy on Vercel

ALFAMVIES is a dynamic Next.js app with server-side API routes, so it needs a Next.js host rather than a static GitHub Pages site.

[**Deploy ALFAMVIES with Vercel**](https://vercel.com/new/import?s=https%3A%2F%2Fgithub.com%2Fmichaelbagel123-spec%2Fmnbvop-bl)

The import flow detects Next.js automatically. The basic site can deploy without provider credentials because Cinemeta supplies the metadata fallback. The generated `.vercel.app` address is public. Connecting a Vercel account to this GitHub repository is a one-time authorization; after that, pushes to `main` can trigger production deployments automatically. Add server-side environment variables later only for optional integrations such as TMDB, Jellyfin, Vimeo OTT or YouTube.

A public deployment does not grant streaming rights or provide commercial movie/anime files. ALFAMVIES plays media that is in a connected Jellyfin library, a connected public Vimeo OTT catalogue, or a verified embeddable Creative Commons YouTube result; other titles show official provider options.

## API routes

- `GET /api/search?q=...&type=movie`
- `GET /api/search?q=...&type=series`
- `GET /api/search?q=...&type=anime`
- `GET /api/search?q=...&type=cartoon`
- `GET /api/watch?id=...`
- `GET /api/jellyfin/status`
- `GET /api/jellyfin/proxy/...` — same-origin authenticated Jellyfin media/image proxy.
