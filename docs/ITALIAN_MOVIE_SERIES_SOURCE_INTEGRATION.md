# Italian movie and series source integration

This guide records the source projects reviewed for ALFAMVIES and the adapters they can actually use. The integration target is **movies and TV series/episodes**; anime sources are intentionally excluded from this source set.

## What is now supported in ALFAMVIES

- Direct MP4/WebM files.
- Browser-ready HLS manifests.
- Browser-ready, unencrypted DASH manifests from configured Stremio add-ons.
- DASH playback with a Widevine licence endpoint supplied by an authorised partner feed, using Shaka Player.
- Exact partner-feed episode resolution by series ID, season and episode.
- MANGO audio-language selection from the actual media tracks.
- A human dub is only labelled as a genuine human-recorded dub when the feed attests the recording and provides a rights reference, and the matching rendition exists in the media.

The Stremio adapter deliberately rejects streams marked `notWebReady` and streams that require provider-specific `proxyHeaders`. It does not follow torrent hashes, magnets, opaque embeds or protected DASH streams from Stremio add-ons.

## Repository compatibility map

| Project | Format / role | ALFAMVIES status |
|---|---|---|
| [MammaMia](https://github.com/UrloMythus/MammaMia) | Stremio movie/series resolver | Fits the existing Stremio adapter only when a returned stream is a browser-ready HTTPS HLS, MP4/WebM or clear DASH URL on an allowlisted host. Entries requiring a proxy or special headers are not supported by this adapter. |
| [ToastFlix](https://github.com/qwertyuiop8899/toastflix-sidecar) | Stremio add-on plus an audio-playlist sidecar | The add-on can fit the same direct-stream limits. The sidecar is not a general media-source resolver and is not part of MANGO's runtime. |
| [Pezzottio / Pezz](https://github.com/manuel09/pezz) | Stremio movie/series resolver with HLS proxy logic | Browser-ready direct streams can fit the Stremio adapter. Proxy-dependent streams and provider-header flows remain unsupported here. |
| [Stremify](https://github.com/stremify/stremify) | Archived Stremio add-on | Only direct, browser-ready streams can fit the current adapter. Archived status makes it a lower-priority source. |
| [WebStreamrMBG](https://github.com/newman2x/WebStreamrMBG) | Stremio resolver | Direct web-ready HLS/MP4/clear DASH can fit. Results requiring MediaFlow, special headers or other proxy handling are rejected. |
| [OwnerPlugins Pluto TV M3U](https://github.com/OwnerPlugins/pluto-tv-m3u) | Regional Live TV and VOD M3U playlists | Confirms an Italian VOD listing exists, but an M3U playlist is not a stable title/episode API. The project states personal-use terms; its transient stream URLs are not imported as a public ALFAMVIES playback feed. |
| [BuddyChewChew Pluto playlists](https://github.com/BuddyChewChew/pluto) | Regional Pluto live-channel M3U playlists | Live TV only. It is not a movie/episode resolver. |
| [Pluto VOD Kodi add-on](https://github.com/wetdreams69/plugin.video.pluto_vod) | Kodi search, categories, series/season/episode selection, DASH and Widevine | Its Kodi UI/runtime is not imported. Its DASH + Widevine flow informed the generic Shaka playback support. ALFAMVIES needs an authorised feed and licence endpoint of its own. |
| [PlutoFetch](https://github.com/x1colegal/PlutoFetch) | Python CLI for Pluto VOD/Live TV downloading and local TCP streaming | Not a Next/Vercel provider adapter. It relies on Python, local processing and optional FFmpeg. It is not used as a server-side downloader or stream relay. |
| [plutovod](https://github.com/josemtocco/plutovod) | Brazil-specific Pluto VOD M3U generator plus Cloudflare Worker resolver | Its catalogue and worker are region-specific to Brazil; not a ready-made Italy feed. Its short-lived-token pattern is useful architectural context, but no token or restriction bypass is implemented. |
| [Angelitto Kodi repository](https://github.com/angelitto2005/repository.angelitto) | Kodi movie/series scraper add-ons | Kodi plugin modules are not Stremio manifests or browser URLs. They are not imported into the web app. |
| [Stream4Me Kodi add-on](https://github.com/Stream4me/addon) | Kodi channel/server modules | Kodi runtime and scraper code require a separate, source-by-source adapter; not a direct ALFAMVIES integration. |
| [Italian HTTPS Stremio add-on](https://github.com/jappoman/stremio-italian-https) | Anime-focused Stremio add-on | Excluded from this movie/series source set because its resolvers are animation-only. |

## Stremio add-on configuration

The existing Stremio adapter can read up to four reviewed add-ons using `ALFAMVIES_STREMIO_ADDONS_JSON`. Each entry must include its manifest URL, exact allowed HTTPS media hosts, territory and a rights/entitlement reference. Set `ALFAMVIES_STREMIO_ADDONS_REVIEWED=true` only after the operator has reviewed the add-on and the right to use the specific source.

A source is accepted only if it resolves to an allowlisted direct MP4/WebM file, HLS manifest or clear DASH manifest. A provider returning `notWebReady`, `proxyHeaders`, a magnet/torrent, or an external page is not treated as an in-player source.

## Pluto TV authorised partner-feed slot

A Pluto VOD provider slot is registered. It is **not configured by default**. It uses the existing partner-feed contract and requires these server-side environment variables:

```dotenv
ALFAMVIES_PARTNER_PROVIDER_ID=pluto-tv
ALFAMVIES_PARTNER_FEED_URL=https://partner.example/feed.json
ALFAMVIES_PARTNER_FEED_TOKEN=replace-with-secret
ALFAMVIES_PARTNER_ALLOWED_HOSTS=partner.example,media.example,license.example
ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED=true
```

All manifest, media, reference and licence hosts must be explicitly allowlisted. The feed must assert reviewed title-level rights and territory/window availability. The sample below is a schema illustration, not a Pluto API response or usable credential:

```json
{
  "schemaVersion": 1,
  "providerId": "pluto-tv",
  "entries": [
    {
      "id": "sample-movie",
      "category": "movie",
      "mediaType": "movie",
      "title": "Sample Movie",
      "year": "2024",
      "overview": "Example description",
      "poster": "https://partner.example/poster.jpg",
      "referenceUrl": "https://pluto.tv/",
      "playback": {
        "delivery": "dash",
        "url": "https://media.example/sample.mpd",
        "mimeType": "application/dash+xml",
        "drm": {
          "system": "widevine",
          "licenseUrl": "https://license.example/widevine"
        }
      },
      "humanDubs": [
        {
          "language": "it",
          "label": "Italian",
          "renditionName": "Italian",
          "recordingType": "human-recorded",
          "rightsReference": "sample-audio-rights-reference"
        }
      ],
      "rights": {
        "reference": "sample-title-rights-reference",
        "territories": ["IT"],
        "operatorApproved": true
      }
    },
    {
      "id": "sample-series",
      "category": "series",
      "mediaType": "tv",
      "title": "Sample Series",
      "year": "2025",
      "season": 1,
      "episode": 1,
      "episodeTitle": "Pilot",
      "overview": "Example episode description",
      "poster": "https://partner.example/series-poster.jpg",
      "referenceUrl": "https://pluto.tv/",
      "playback": {
        "delivery": "dash",
        "url": "https://media.example/sample-episode.mpd",
        "mimeType": "application/dash+xml",
        "drm": {
          "system": "widevine",
          "licenseUrl": "https://license.example/widevine"
        }
      },
      "humanDubs": [],
      "rights": {
        "reference": "sample-episode-rights-reference",
        "territories": ["IT"],
        "operatorApproved": true
      }
    }
  ]
}
```

For a series, publish one feed row per episode. Rows for the same series share the same `id`; each row supplies a distinct `season` and `episode`. ALFAMVIES groups the rows into one series search result and resolves the exact episode requested by MANGO.

The Widevine licence endpoint is passed to the browser's Shaka Player DRM interface. ALFAMVIES does not extract keys, remove DRM, defeat geo-restrictions, or bypass a provider's access controls. If the partner requires additional licence request headers, cookies, device attestation or a proprietary SDK, that flow needs a documented, authorised partner implementation before it can be connected.

## MANGO Italian-audio rule

A stream title containing `ITA`, a provider being Italian, or a country-specific playlist does not prove that the playable media contains an Italian dubbed audio track. MANGO checks the actual HLS/DASH/browser audio tracks. The feed may declare a human dub only when it also supplies:

- `language`, e.g. `it`.
- `label`, e.g. `Italian`.
- The exact `renditionName` exposed by the media.
- `recordingType: "human-recorded"`.
- A non-empty `rightsReference` for that audio recording.

The UI must not present subtitles, an Italian source country, AI dubbing, or an unverified audio track as a human-recorded dub.
