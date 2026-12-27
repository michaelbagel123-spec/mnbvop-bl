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

## Provider architecture

Adapters implement a shared contract in `lib/streaming/contracts.ts`. The current registry lives in `lib/streaming/registry.ts`; individual adapters are in `lib/streaming/adapters/`. Search returns normalized catalogue items. The primary playback path uses browser-playable direct files, HLS manifests or DASH manifests from configured providers. If none is available, the watch API also exposes a separate legacy external-server fallback; those embeds are clearly marked unverified and are not counted as Italian-audio-verified playback.

### Integrated or configurable sources

- **Wikimedia Commons** — metadata-only in the Italian-only build. Although some files are directly downloadable under open licences, Commons does not reliably declare the spoken-audio language for each file, so the source is not registered for playback.
- **Vimeo OTT** — review-required and disabled as an in-player source. Its iframe embed does not let ALFAMVIES inspect or enforce the Italian audio track. The old adapter code is retained but is not registered for playback.
- **TMDB and Cinemeta** — metadata and discovery only. They do not provide video files or grant playback rights.
- **MyDubList** — read-only anime dub-availability metadata from a CC BY 4.0 dataset. ALFAMVIES maps AniList IDs to MyAnimeList IDs and checks the English, Spanish, German, French, Italian and Russian listings. It does not provide audio files or playback links.

### Automatic authorised-source failover

When multiple configured partner or add-on sources match a title and pass ALFAMVIES' rights and Italian-audio declaration checks, the player tries the first eligible source automatically. If source resolution, media loading, stream startup or Italian-audio verification fails, it advances to the next untried eligible source. The manual source selector remains available after playback starts.

This automatic failover applies only to configured direct-file, HLS and DASH sources whose rights and Italian-audio declarations can be checked. It does not automatically cycle through the 11 legacy external iframe hosters: browsers cannot inspect cross-origin players to tell whether their internal video actually started or which audio track is playing. A generic iframe load event or network response is not a playback-health signal.

### Automatic quality selection

ALFAMVIES prefers the highest available picture quality automatically. HLS playback starts from the highest advertised video rendition without a player-size cap, then adaptive bitrate can step down if the connection cannot sustain it. DASH uses adaptive bitrate with no video-element or screen-size cap, and Stremio source ranking prefers the highest advertised resolution after Italian-audio eligibility is checked. Direct MP4/WebM files play at the resolution encoded by that single source.

Third-party iframe players manage their own quality settings. ALFAMVIES cannot force maximum quality inside those cross-origin players or guarantee a resolution their source does not provide. Actual playback quality is limited by the source, device decoding capability and available bandwidth.

### Legacy external player fallback

The player retains the 11 historical Streamly-compatible external server entries from `lib/streamly-servers.ts`: VidFast Pro, VidKing, StreamFlix, VidSrc To, VidLink Pro, Smashy Stream, VidCore, XPass, VidRock, VidNest and PrimeSrc. They are a fallback after configured direct/HLS/DASH sources, not the 13-entry homepage provider directory.

These are third-party iframe players. ALFAMVIES does not host or proxy their media and cannot inspect their audio tracks, title availability, playback quality or distribution rights. The player therefore labels them as external and audio-unverified. A network response only means the host answered; check that the external player actually offers spoken Italian audio. Subtitles do not count as Italian audio.

### External-player ad-risk order

The 11 legacy iframe servers are ordered by the best available public evidence about popups, popunders and advertising. PrimeSrc is the initial choice because a recent passive browser scan recorded no popups or aggressive-ad hosts on initial load; that scan did not test clicks, and community filter rules document click-triggered ad behavior. Smashy Stream is next based on its published claim that its primary server has no ads, but the exact player hostname used here has not been independently verified against that claim. VidRock, XPass and StreamFlix have insufficient reliable ad-behavior evidence, so they remain ahead of providers with explicit ad reports but are not labelled ad-free. VidLink has conflicting reports, VidFast has community popunder-removal scripts, VidCore's ad-free claim conflicts with independent observations, VidKing has reports of player ads, VidSrc has click-triggered popups, and VidNest has repeated popup/VAST/redirect complaints.

The 29 additional candidate URLs previously present in the builder were not in the site's frame-src allowlist and therefore were not actually usable in the player. They are not offered until their domains and playback behavior are reviewed and deliberately allowlisted. Provider URLs and playback connection behavior for the 11 existing servers are unchanged; only the default and fallback order changes. Cross-origin iframe contents cannot be reliably inspected by ALFAMVIES, so this ranking is a best-effort priority order, not a guarantee that any third-party player is ad-free.

### Read-only HLS/DASH advertising-marker inspection

ALFAMVIES includes a conservative diagnostic utility for HLS and DASH manifest text. It recognises explicit HLS cue-out/cue-in and SCTE-35 tags, ad-labelled HLS date ranges, SCTE/ad-related DASH EventStream schemes, and weak ad-related DASH Period labels.

This inspection is deliberately **not connected to the playback startup path**: it does not fetch manifests, rewrite playlists, remove segments, change URLs, or block playback. That keeps it from adding network latency or damaging otherwise playable streams. A clean result means only that no recognised marker was found; it does not prove a stream is ad-free. Server-side ad insertion can have no visible ad markers, and some markers may be informational rather than proof that a particular segment is an advert. Do not use these findings to block or rewrite playback without provider-specific validation and regression tests.

Run the regression tests with:

```bash
npm run test:ad-markers
```

### Stremio add-on playback adapter

ALFAMVIES can connect an operator-reviewed Stremio add-on manifest for movies and TV episodes through `ALFAMVIES_STREMIO_ADDONS_JSON`. This is a generic Stremio protocol adapter; no public add-on is enabled by default. Each configured entry must include:

- `id`, `name`, and an HTTPS `manifestUrl`;
- `allowedHosts`: exact hostnames for the manifest, returned media and posters;
- `territories` and `rightsReference` for the operator's title/territory entitlement review;
- `operatorApproved: true`, with `ALFAMVIES_STREMIO_ADDONS_REVIEWED=true` set only after reviewing the source and applicable rights;
- `adFreeAttested: true` and `adFreeReference`: a written supplier commitment plus operator review for this exact source. Without both, the add-on is ignored.

The adapter supports searchable Stremio movie/series catalogues and direct stream lookup by IMDb (`tt...`) or TMDB ID. It checks the add-on manifest's supported media types and ID prefixes, then resolves the exact movie or requested season/episode. Only HTTPS MP4, WebM, HLS and DASH URLs on the configured host allowlist are accepted, and the add-on must carry the explicit ad-free attestation above. It filters out streams without an Italian language declaration, and ignores Italian-subtitle-only hints, redirects, magnet/torrent hashes, external-page links and arbitrary embeds. Requests are time-limited, response-size-limited and cached briefly to avoid unnecessary upstream load.

ALFAMVIES is now **Italian-audio-only**. The requested audio language is fixed to Italian (`it`); it is not a user-selectable multi-language preference. The Stremio adapter only returns browser-ready sources whose stream metadata identifies Italian (`it`, `ITA`, `Italian` or `Italiano`). It never falls back to an unlabelled or non-Italian stream. The watch API rejects embedded sources and any resolved source that does not declare Italian audio.

Before enabling the player controls, MANGO checks the actual media tracks where the browser exposes them. For HLS and DASH, an Italian rendition must be present and selected; for native media, an Italian audio track must be present and enabled. If a source exposes no separate audio-track list, playback is allowed only when the source declares a single Italian audio language for that media item. If the detected tracks contradict the declaration or Italian audio cannot be verified, playback is stopped. Subtitles are separate and never count as Italian audio.

A source's `language`/title metadata is a provider declaration, not independent proof of the spoken recording. A supplier-attested **human dub** remains a distinct status and still requires the exact matching `humanDubs` rendition and language-specific rights reference. No add-on credentials, manifest URL, title catalogue or content feed is included in this repository.

### MANGO dub-availability discovery

The GET /api/dubs?anilistId=<id> endpoint reads MyDubList's public CC BY 4.0 dataset. It first maps the AniList ID to its MyAnimeList ID, then checks the dataset's language lists. MyDubList confidence tiers mean: low (at least one automatic source or manual curation), normal (at least two), high (at least three), and very-high (at least four). Manually curated entries appear in every tier regardless of automatic source count. Partial entries are kept separate and are not complete dub reports.

This is **availability metadata only**. It does not deliver or host the audio, identify a downloadable source, establish that a track is human-recorded, or grant ALFAMVIES playback rights. The DUB menu displays the report as a discovery hint, but keeps the language disabled unless an actual matching audio rendition is present and the existing MANGO supplier attestation confirms a human recording and the relevant rights. The UI includes the required dataset attribution: “Dub data © MyDubList — https://mydublist.com — CC BY 4.0”.

The current mapping and language data are fetched from the public MyDubList GitHub dataset and cached for six hours. If MyDubList is unavailable, the player continues to work and the metadata hint is omitted.

### Authorised commercial partner-feed adapter

The optional `partner-feed` adapter is ready for a supplier-provided JSON feed after ALFAMVIES has a distribution agreement and credentials. It supports MP4/WebM files, HLS playlists and DASH manifests (including a supplier-provided Widevine licence endpoint) for movies, series, anime, cartoons, documentaries, live TV and authorised sports events. It does not scrape unofficial hosts or infer playable streams from metadata.

The feed must use schema version `1` and identify its supplier as `sofast`, `fast-channels-tv`, `vubiquity`, or `pluto-tv`. Each item supplies an ID, category, media type, title, playback URL and MIME type, an `audioLanguages` declaration containing Italian (`it`) or a supplier-attested Italian `humanDubs` rendition, a supplier reference URL, and rights evidence (an entitlement reference, territories, `operatorApproved: true`, and optional start/end dates), plus `advertising: { "mode": "none", "supplierAttested": true, "reference": "..." }` for the exact rendition. Entries without this advertising attestation are rejected. The operator must set `operatorApproved` only after independently reviewing the underlying agreement and title/event entitlement. Items without current rights for `STREAMING_REGION` are filtered out. Feed, media, poster and reference URLs must use HTTPS and an exact host listed in `ALFAMVIES_PARTNER_ALLOWED_HOSTS`. The feed requires a server-side bearer token. HLS delivery also requires supplier CORS permission for manifests and media segments. Only the supplier-declared and allowlisted DRM flow is supported; ALFAMVIES does not extract keys or bypass DRM, cookies, device checks or geo restrictions. Arbitrary iframe embeds are not accepted.

For MANGO, a feed may additionally include a `humanDubs` array. Every entry must identify `language`, a viewer-facing `label`, the exact `renditionName` exposed by the media audio track, `recordingType: "human-recorded"`, and a per-dub `rightsReference`. The HLS master playlist must contain the corresponding alternate-audio rendition (or a compatible media file must expose that native audio track). ALFAMVIES only enables a language when both the supplier attestation and the exact track are present. An ordinary detected audio track is not automatically treated as a dub. AI-generated tracks are not accepted by this MANGO contract. Supplier attestations and rights references must be checked against the signed agreement and title/territory avails; the field is not independent proof by itself.

Example feed fragment (illustrative only; the rendition name must match the actual HLS/native track):

```json
{
  "humanDubs": [
    {
      "language": "en",
      "label": "English — studio dub",
      "renditionName": "English",
      "recordingType": "human-recorded",
      "rightsReference": "contract-avails-reference"
    }
  ]
}
```

Configure `ALFAMVIES_PARTNER_PROVIDER_ID`, `ALFAMVIES_PARTNER_FEED_URL`, `ALFAMVIES_PARTNER_FEED_TOKEN` and `ALFAMVIES_PARTNER_ALLOWED_HOSTS` only after a supplier provides them. The adapter also requires `ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED=true`, which the operator must set only after reviewing the contract and item/event entitlement schedule. Each feed entry must also include `rights.operatorApproved: true`. A populated environment is labelled **feed set — verify**, not fully integrated. ALFAMVIES also rejects any source without an explicit ad-free attestation; this is a supplier commitment checked by the operator, not automatic proof against a dishonest supplier or hidden in-stream ads. Returned titles still need rights review and an actual in-player test before public launch. No supplier credential or agreement is included in this repository.

### Supplier integrations prepared, but not connected

- **SoFast** and **Vubiquity** are the lead VOD licensing candidates for MANGO. SoFast publicly offers rights-cleared VOD files/feeds/API and rights windows; Vubiquity publicly offers global film/TV content licensing, localization talent/studio partnerships, audio-dub origination/QC and VOD packaging. Neither has issued ALFAMVIES an agreement, title-level avail list, human-dub masters or technical feed yet. Vubiquity is enabled as a candidate partner-feed ID, not as a connected account.
- **AniBiz** is a direct anime-rights marketplace route to verified licensors, not a playback API or media host. Any licensed anime must still arrive with actual authorized dubbed audio assets.
- **Studio Dome** is a potential independent-film licensing and dubbing route; its public materials advertise dubbed audio tracks, but human voice talent and asset rights must be confirmed before onboarding.
- **Sports** needs event/competition rights and an authorised live/replay feed.
- **Music** needs label, publisher, performer and territory permissions.
- **Games** needs a game publisher/distribution or cloud-gaming integration.
- **Live TV** needs authorised channel feeds, territory rights and schedule/EPG data.


Additional dubbing-studio partners for authorized human voice recording can include ZOO Digital, VSI Group, Iyuno, Deluxe and **AniLibria Studio** (Russian studio with a public voice roster and dubbing services). Community discovery leads include **SameBand** and the VGA Stream directory (Russian), **Doppiaggio Blue Amatoriale** (Italian), **HaruHaruDubs** and **Over9000!Studio** (German), **La guilde doubleuse** and RythmoClip (French), and **DUBVERSE / Fandoblaje** and **Yashua Dub Studios** (Spanish). These are creator/studio contacts or indexes, not rights-cleared libraries; do not mirror public videos or extract audio without written permission from the recording owner and authorization from the underlying content rights holder. These services can create actual actor-recorded dubs, but they do not automatically grant streaming rights to the film or series. The title's rights holder must authorize a new dub and the resulting recording must be separately licensed to ALFAMVIES. All MANGO orders must exclude synthetic voice generation and voice cloning.

### Vidy / 1Flow review status

Vidy publishes iframe routes for movies, TV and anime using TMDB/AniList identifiers. ALFAMVIES lists it as **review-required**, not enabled. The public embed documentation does not establish that its streams are rights-cleared for ALFAMVIES, that commercial third-party use is permitted, or that the service supplies live TV, sports, music or games. It must not be promoted to an active playback source until these items are verified in writing.

## Viewer features

- **Italian-only playback:** the DUB menu contains Italian only. ALFAMVIES selects an Italian audio rendition and blocks playback when the source does not declare Italian audio or the browser exposes conflicting/non-Italian tracks. Subtitle tracks never qualify as audio.
- **Subtitles:** the player exposes subtitle tracks declared by an HLS manifest and WebVTT (.vtt) tracks supplied in an authorised partner-feed entry. Subtitle URLs must use HTTPS and a host explicitly listed in ALFAMVIES_PARTNER_ALLOWED_HOSTS. SRT/TTML subtitle files must be converted to WebVTT before they are supplied through this feed.
- **Continue Watching:** playback position is saved in browser local storage and shown in a dedicated homepage shelf. It resumes on the same browser profile; it is not account-based or cross-device synchronised.
- **Official provider offers:** when a movie or series has no in-player source, ALFAMVIES can show official provider links. Offers that JustWatch or TMDB explicitly classifies as ad-supported (`ADS` / `With ads`) are excluded. Links open the provider website; they are not video streams and do not establish Italian audio availability. This filtering only affects recommendations shown by ALFAMVIES: third-party streaming sites and embedded players control their own advertising, which ALFAMVIES cannot reliably remove from a cross-origin iframe. JustWatch lookups are best-effort and cover movies and TV shows. The homepage and player shell contain no first-party ad SDK or ad slots.
- **Anime discovery:** AniList powers anime search and trending discovery, with a separate current-season shelf limited to anime AniList marks as currently releasing. AniList is metadata only and does not supply playable video.
- **Italian anime audio discovery:** MyDubList may provide Italian-dub availability metadata for anime, but that report is not a playable source or proof of the audio in a specific stream. ALFAMVIES still requires an Italian-declared source and checks the actual media tracks where exposed.
- **Source selection and status:** when more than one Italian-audio-qualified playback adapter resolves an exact title match, the player offers a source picker. Legacy external iframe embeds are no longer returned by the watch API because ALFAMVIES cannot inspect or enforce their audio tracks.

## Progressive web app

ALFAMVIES can be installed from supported browsers. The app manifest, matching brand icon, service-worker registration and offline fallback provide an app-like shell; the service worker only caches the app shell and static Next.js assets. Search, catalogue APIs and video playback still require a network connection. On iPhone and iPad, use Safari's Share menu and choose **Add to Home Screen**.

The install flow and PWA approach are informed by the installable-app features in [moviesrc](https://github.com/michelevettone/moviesrc). ALFAMVIES does not import that project's Vixsrc/VidSrc players or direct-stream resolver.

## Playback truthfulness

A metadata result is not a playable stream. A TMDB regional watch-provider listing is not permission or a video URL for ALFAMVIES. Cards are marked as verified in-player only when an active adapter returns an Italian-declared media item; the browser then verifies/selects the Italian track before enabling player controls. When no such source exists, the watch screen may show the separate historical external-server menu. Those iframe players are explicitly marked audio-unverified and do not satisfy ALFAMVIES' Italian-audio verification checks. Unsupported titles still show an explicit provider-status message rather than a fake verified Play button.

A universal commercial service needs multiple content agreements. Rights, territories, delivery manifests, DRM requirements, provider credentials and technical terms are controlled by each rights holder/distributor. This code supplies the integration framework; it cannot manufacture catalogue rights or provider access.

## Excluded

ALFAMVIES does not use YouTube playback, Internet Archive, Jellyfin or Streambert's unofficial third-party hoster/anime scraping sources.

## Configuration

- Node.js 20.9 or newer.
- `TMDB_API_KEY` or `TMDB_READ_ACCESS_TOKEN` is optional for broader metadata discovery. Review TMDB's current API terms before commercial use.
- The legacy `VIMEO_OTT_API_KEY` is not used by the Italian-only player; Vimeo iframe playback remains disabled because audio tracks cannot be verified.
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


## Personal collection catalogue

ALFAMVIES includes a browser-local collection manager in the Library, adapted from the inventory workflow in [jareddreyer/catalogue](https://github.com/jareddreyer/catalogue). Saved titles can be marked as wanted, owned, physical, digital, or available through a streaming service, with optional format, quality, owner, season coverage, and notes. Search results can be added directly to the Library.

The collection is stored in the current browser's local storage; it is not an account-backed or shared catalogue. Use **Export backup** and **Import backup** in Collection details to move or restore the saved titles and their metadata. This is a collection-tracking feature only: it does not add video sources or change playback or MANGO audio behaviour.
