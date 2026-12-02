# REDGLASS Cinema

A dark red-glass movie discovery website built with Next.js. The project is designed around one simple Watch Now flow:

1. Search a connected Jellyfin media library first and play the user's own library files directly in the REDGLASS player using a server-side, range-aware stream proxy.
2. For catalogue films, look for an exact title and compatible year match in that verified open collection before offering direct playback.
3. Otherwise, show regional provider listings and a provider link from TMDB so the viewer can continue on an official service.
4. Never invent, scrape, or silently embed an unlicensed stream.

## Run locally

- Node.js 20.9 or newer (required by Next.js 16)
- Install dependencies: \`npm install\`
- Copy \`.env.example\` to \`.env.local\`
- Add a TMDB API Read Access Token (required for the broader movie catalogue and provider availability). Add a YouTube Data API v3 key to enable embeddable Creative Commons movie lookup.
- Start: \`npm run dev\`
- Build: \`npm run build\`

Without a TMDB token, the app still searches a configured Jellyfin library and the Internet Archive.

## Environment

`JELLYFIN_BASE_URL` — HTTPS base URL for your own Jellyfin server (HTTP is accepted only for localhost).\n\n`JELLYFIN_API_KEY` — server-side Jellyfin API key. Never expose it in browser code.\n\n`JELLYFIN_USER_ID` — Jellyfin user ID whose movie library REDGLASS should search.\n\n
\`TMDB_READ_ACCESS_TOKEN\` — server-only TMDB API Read Access Token. Never prefix this with \`NEXT_PUBLIC_\`.

\`YOUTUBE_API_KEY\` — server-only YouTube Data API v3 key used to locate long-form, embeddable videos marked Creative Commons.\n\n\`YOUTUBE_TRUSTED_CHANNEL_IDS\` — optional comma-separated allowlist of YouTube channel IDs. When set, only videos from these channels are eligible for direct playback.\n\n\`STREAMING_REGION\` — two-letter country code for provider availability. Defaults to \`IT\`.

## Important playback limitation

A metadata catalogue is not a streaming-rights licence and does not provide the video files from subscription services. There is no legitimate universal endpoint that returns a playable stream for every commercial film. A direct player can only be offered when the site has a licensed file or an authorized playback integration with the relevant rights holder/provider. YouTube direct embeds use the platform's official player and Creative Commons metadata, not extracted media URLs; the uploader's license declaration should still be reviewed and can be restricted with the trusted-channel allowlist. For other titles this app routes viewers to the provider's official viewing page rather than showing a fake player or an internal source error.

Internet Archive metadata and rights statements can be incomplete or incorrect. This implementation uses conservative recognition rules; review each item and its rights before treating the archive as a source of licensed playback in a production service. Add a rights-review workflow and a takedown/contact process before public launch.

## API routes

- \`GET /api/search?q=...\` — combines TMDB discovery with open-license archive results.
- \`GET /api/watch?id=tmdb:123\` — attempts a verified exact-title/year archive match, then resolves regional provider listings.
- \`GET /api/watch?id=archive:identifier\` — verifies rights metadata and a compatible direct video file before returning the player URL.

**Deployment security:** the Jellyfin stream and image routes are server-side proxies. Before making a REDGLASS deployment public, add your own sign-in / access-control layer so strangers cannot use your server credentials to browse or play your personal library. Use a dedicated read-only Jellyfin account and API key where possible.\n\n## Data providers

- TMDB for movie metadata and regional watch-provider listings.
- Internet Archive for open-license/public-domain catalogue discovery and file metadata.
