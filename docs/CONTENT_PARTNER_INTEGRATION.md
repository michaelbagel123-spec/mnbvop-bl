# ALFAMVIES licensed-content integration plan

## Purpose

This document defines the integration boundary between ALFAMVIES and legitimate B2B content suppliers. It is an engineering contract for partner integrations, not a claim that any supplier has granted access or that a generic feed exists.

ALFAMVIES must own the customer-facing experience: catalogue search, title details, the playback screen, subtitle selection and playback telemetry. A supplier must provide the relevant title rights and either a protected playback endpoint or the licensed media assets needed for ALFAMVIES to host and stream the title.

Internet Archive is not an ALFAMVIES source.

## Non-negotiable playback rule

A title is playable only when all of the following are true:

1. The supplier has granted ALFAMVIES the required VOD rights for the customer's territory and business model.
2. The rights window is currently active and covers the selected film or exact season/episode.
3. The supplier has supplied a working playback endpoint or delivered a complete media package.
4. The stream or asset has passed technical verification.
5. The required DRM and subtitle/audio tracks are available for the selected device and title.

TMDB, Cinemeta and other metadata catalogues identify titles; they do not supply streaming rights or media. A watch-provider listing does not constitute a playable stream for ALFAMVIES.

## Supplier onboarding priorities

| Candidate | Intended role | Publicly advertised offer | Must be confirmed before integration |
|---|---|---|---|
| Allrites | Managed film/TV/kids catalogue for OTT buyers | Buyer subscription, curated catalogue, broadcast-ready delivery, QC and DRM; claims 15,000+ hours and no minimum deal size | Italy avails, exact title list, media delivery/API details, subscription price, minimum term, player and DRM requirements |
| SoFast | Large aggregated VOD catalogue | AVOD/SVOD/TVOD libraries, metadata/artwork and rights management; advertises 250,000+ VOD titles across its wider offering | Actual Italy title count and title list, feed/API schema, video delivery method, costs and commercial commitments |
| Filmhub | Film and series rights plus asset delivery | Buyer licensing; documents video, metadata, artwork and subtitle asset delivery for channel partners | Whether ALFAMVIES qualifies as a buyer/channel partner, Italy rights, current catalogue availability, S3/SFTP onboarding and delivery obligations |
| AniBiz | Anime rights-holder discovery and licensing | B2B anime IP licensing marketplace with title/territory/window-specific proposals | Whether streaming/VOD rights are offered for target titles in Italy, licensee qualification, minimum guarantees, video masters and subtitle delivery |
| Vubiquity | Larger studio and independent film/TV supply | Licensing from hundreds of suppliers; hosted, processed content services | Acceptance of a new independent OTT service, Italy slate, delivery API/feed, price/minimum commitments and DRM |
| WildBrain / Cineverse / Fremantle | Kids, animation, genre and international catalogue expansion | Content sales and distribution portfolios | Buyer eligibility, exact title/territory availabilities, rights windows, asset delivery and costs |
| Vuulr / RightsTrade | Discovery and negotiation marketplace | Buyer-facing film/TV rights discovery and screening | Per-title seller authority, Italy avails, deal terms, delivery and technical rights |

Public catalogue totals are supplier marketing claims, not verified counts of titles available to ALFAMVIES in Italy. No title should be promised until it appears in a current written availability list and the supplier confirms the rights.

## Canonical ALFAMVIES catalogue record

The partner-specific adapter must map each supplier's catalogue into this normalized internal record. The example is illustrative; it is not a supplier's published API schema.

```ts
type MediaKind = "movie" | "series" | "season" | "episode";
type BusinessModel = "svod" | "avod" | "tvod" | "est";

type TerritoryRights = {
  territory: string;          // ISO 3166-1 alpha-2, e.g. "IT"
  businessModels: BusinessModel[];
  validFrom: string;          // ISO-8601 timestamp
  validUntil: string;         // ISO-8601 timestamp
  status: "pending" | "cleared" | "blocked" | "expired";
  evidenceRef: string;        // contract/avails reference stored server-side
};

type CaptionTrack = {
  language: string;           // BCP-47, e.g. "it", "en", "ja"
  label: string;
  format: "vtt";
  url: string;                // HTTPS URL on an explicitly allowed partner host
  forced?: boolean;
  closedCaptions?: boolean;
};

// The generic partner-feed adapter accepts WebVTT only. SRT/TTML must be
// converted before onboarding, and caption rights must match the programme.
type AudioTrack = {
  language: string;           // BCP-47
  label: string;
  channels?: string;
};

type HumanDubTrack = {
  language: string;           // BCP-47 MANGO code: de, it, fr, es or ru
  label: string;              // Viewer-facing language/studio label
  renditionName: string;      // Exact HLS NAME or native audio-track label
  recordingType: "human-recorded";
  rightsReference: string;    // Per-language title/territory dub-rights evidence
};

type VideoRendition = {
  width: number;
  height: number;
  bitrate?: number;
  codec?: string;
};

type NormalizedTitle = {
  id: string;                 // ALFAMVIES stable ID
  supplier: string;
  supplierAssetId: string;
  kind: MediaKind;
  parentId?: string;          // series/season relationship
  seasonNumber?: number;
  episodeNumber?: number;
  title: string;
  originalTitle?: string;
  synopsis?: string;
  releaseYear?: number;
  runtimeSeconds?: number;
  territories: TerritoryRights[];
  captions: CaptionTrack[];
  audioTracks: AudioTrack[];
  humanDubs?: HumanDubTrack[];
  renditions: VideoRendition[];
  assetState: "metadata_only" | "ingesting" | "ready" | "failed";
};
```

The adapter must not mark a title playable based on metadata presence. It must evaluate the customer's territory, business model, the current time, rights status, exact episode identity and asset state.

## Playback resolver contract

The browser calls ALFAMVIES, never a supplier's private API directly.

1. The browser requests `GET /api/watch?id=<alfamvies-title-id>`.
2. The server loads the normalized title and the customer's territory/business model.
3. The server checks rights and exact episode availability.
4. The server calls the supplier adapter using server-side credentials.
5. The adapter returns a short-lived playback descriptor or an internal asset ID.
6. ALFAMVIES checks the manifest/asset and returns a same-site player configuration.
7. The player starts HLS or DASH playback and loads only the caption/audio tracks allowed for the title.

A future response shape may look like this:

```ts
type LicensedPlayback = {
  titleId: string;
  protocol: "hls" | "dash" | "mp4";
  manifestUrl: string;        // short-lived, never a permanent public URL
  expiresAt: string;
  drm?: {
    system: "widevine" | "fairplay" | "playready";
    licenseUrl: string;
    requestHeaders?: Record<string, string>;
  };
  captions: CaptionTrack[];
  audioTracks: AudioTrack[];
  humanDubs: HumanDubTrack[];
  renditions: VideoRendition[];
};
```

Never expose supplier API keys, permanent signing secrets, or DRM credentials in client-side JavaScript. Signed stream URLs should be scoped, short-lived, and checked by the server.

## MANGO human-dub requirements

MANGO is for real, human-performed dubs only; it is not an AI voice-generation pipeline. A supplier may declare a dub only when it is a genuine human-recorded performance and ALFAMVIES has explicit title-, language-, territory- and window-level rights to play that recording. Each language entry must carry a BCP-47 language code, a viewer label, the exact audio rendition name in the media, `recordingType: "human-recorded"`, and its own rights evidence reference.

For HLS, the supplied master playlist must include the matching alternate-audio rendition and the `renditionName` must match its HLS `NAME` value. For a compatible MP4/WebM source, the named track must be exposed through the browser's native audio-track list. A declared dub without a matching, playable media track remains unavailable. An audio track detected in a stream without the human-recording and rights attestation is never labelled or selectable as a MANGO dub.

Do not pass AI-generated dubbing, voice-cloned replacement speech, subtitles, commentary, or an unverified track as a genuine dub. MANGO cannot manufacture a recording or rights; the supplier must deliver the actual audio rendition.

## Two permitted delivery modes

### A. Supplier-hosted protected streaming

The supplier provides HLS/DASH playback endpoints, access tokens and any required DRM licence service. ALFAMVIES uses its own player UI and retrieves short-lived playback configuration from its server.

This mode is appropriate only when the supplier contract explicitly allows embedding/playing the stream in ALFAMVIES and the stream is authorized for the exact territory and business model.

### B. Licensed asset delivery and ALFAMVIES hosting

The supplier delivers the licensed master video, audio, captions, artwork and metadata using a documented file transfer or feed. ALFAMVIES stores the assets in controlled object storage, packages adaptive HLS/DASH renditions, optionally applies multi-DRM, and serves them through its CDN.

This mode gives ALFAMVIES more control over the in-site experience, but requires storage, transcoding, CDN bandwidth, monitoring, rights-window takedown automation and a DRM provider where the licence requires it.

Do not assume that a supplier's "ready-to-integrate" wording means it provides a hosted embed player or a public playback URL. Confirm the exact delivery mode in writing.

## Browser playback and accessibility requirements

The current web app includes an HTML video element and HLS.js. That is a starting point for ordinary HLS playback, not a complete premium OTT DRM stack.

Before accepting a supplier, confirm:

- HLS and/or MPEG-DASH manifest support.
- Actual 1920x1080 source or rendition availability for each target title.
- Adaptive bitrate renditions and a stable CDN.
- Subtitle tracks in WebVTT or TTML (SRT can be converted during ingestion).
- Track metadata using BCP-47 language codes.
- Audio-language tracks and accessibility captions where supplied.
- Browser/device DRM requirements: Widevine, FairPlay and/or PlayReady.
- CORS, token and referrer requirements for playback from the ALFAMVIES domain.
- Seeking, byte-range or segment delivery, retries and token expiry behavior.

If a provider requires DRM or DASH support beyond the existing HLS.js path, evaluate Shaka Player or another player that meets the partner's documented platform/DRM matrix. Do not add a player library blindly before the actual supplier protocol and DRM requirements are known.

## Required supplier questions

Ask every supplier for the following in writing:

1. Are you onboarding a new independent branded OTT platform, and what company/financial documentation is required?
2. Can you provide the current title-level availability export for Italy, including movies, series, seasons and episodes?
3. For each title, which rights are offered: SVOD, AVOD, TVOD or EST? What are the start/end dates and exclusivity/holdback restrictions?
4. Are exact titles such as Spider-Man, SpongeBob, One Piece and Dragon Ball included in the Italy offer? List exact versions/seasons/episodes and do not answer only by franchise.
5. Do you supply a hosted HLS/DASH stream or deliver downloadable media packages to our storage?
6. Can playback run inside our own website under our own brand, without a consumer-facing supplier redirect or third-party player page?
7. What resolution, codecs, bitrates, audio languages and subtitle languages are available per asset?
8. Which DRM, licence-server and token mechanisms are required?
9. Can you provide sandbox credentials, sample assets, API/feed documentation and a test title with written playback permission?
10. What are the setup fee, subscription/minimum guarantee, per-title fee, revenue share, bandwidth/delivery charges and minimum term?
11. How are title replacements, rights expirations, takedowns and catalogue refreshes communicated?
12. What support/SLA applies when a title fails to play?

## Pilot acceptance test

Do not sign a large catalogue deal based only on a catalogue count or demo reel. Require a pilot slate and test:

- At least 3 current feature films across different distributors.
- At least 2 full TV series with multiple seasons and complete episode mapping.
- At least 3 anime titles, including a full season with all episodes.
- At least 2 children's/cartoon series.
- At least 2 titles with Italian subtitles and at least 2 with multiple audio or subtitle languages.
- At least one real 1080p asset.

For each pilot title:

1. Confirm a signed rights/avails entry for Italy and the intended business model.
2. Ingest or request the real playback descriptor using production-like credentials.
3. Verify that the HLS/DASH manifest is reachable and that at least one actual media segment/asset can be fetched.
4. Decode video and audio, check duration, dimensions and seeking.
5. Select every supplied subtitle and audio track.
6. Test from the ALFAMVIES domain on Chrome, Safari and a mobile browser.
7. Verify token expiry, playback after refresh, and rights-window expiry behavior.
8. Record a pass/fail report per title. A title is not counted as playable until all applicable checks pass.

The pilot target is 100% success for the selected test slate, not 100% of all films ever made. Catalogue expansion then proceeds through additional supplier deals and title-level rights acquisition.

## Current implementation status

- [x] Remove Internet Archive from search and playback.
- [x] Remove the Archive-only Rivulet proxy.
- [x] Keep metadata search separate from actual playback availability.
- [ ] Obtain a supplier's current Italy catalogue and written licensing offer.
- [ ] Select the supplier delivery mode (hosted HLS/DASH or asset delivery).
- [ ] Obtain sandbox credentials and permitted sample assets.
- [ ] Implement the first real supplier adapter.
- [ ] Add territory/business-model rights checks to the production catalogue.
- [ ] Verify a complete film and a full season inside the ALFAMVIES player.
- [ ] Add the supplier-required DRM stack and multilingual subtitle/audio UI.
- [ ] Expand the catalogue after the pilot passes.

## Research references

Supplier public information reviewed for this plan:

- Allrites buyer programme: https://www.allrites.com/buyer
- SoFast VOD content supply: https://www.sofast.tv/vod/
- Filmhub buyers: https://filmhub.com/buyers
- AniBiz: https://anibiz.com/
- Vubiquity content licensing: https://www.vubiquity.com/service/content-licensing/
- Vubiquity Content Cloud: https://www.vubiquity.com/service/content-cloud/
- WildBrain: https://www.wildbrain.com/
- Cineverse: https://www.cineverse.com/
- Fremantle: https://fremantle.com/
- Vuulr: https://vuulr.com/
- RightsTrade: https://rightstrade.com/


## Additional direct-distribution routes identified

These routes broaden category coverage beyond the managed aggregators. They are sales/inquiry routes, not guaranteed catalogues or turnkey playback APIs.

| Route | What the official source establishes | Why ALFAMVIES should approach it | Must not be assumed |
|---|---|---|---|
| Toei Animation Europe | Its EMEA distributor says it distributes/exploits Toei animated TV series and films across Europe, Africa and the Middle East, supplying TV channels, video editors, film distributors and online platforms. Its public catalogue includes One Piece, Dragon Ball, Saint Seiya, Sailor Moon and Digimon. | Best direct anime route identified for Italy/Europe; contact the EMEA team with a streaming-rights brief. | A franchise in its catalogue does not mean all seasons, films or current windows are free for Italian VOD. Confirm exact title, season, episodes, rights group, language and term. |
| BBC Studios Sales | The official sales portal is a catalogue of material available to licensed customers and offers a formal request-access registration. | Direct route for premium scripted, factual, documentary and entertainment TV if ALFAMVIES qualifies as a buyer. | Registration is not a licence or an offer to supply; the portal terms explicitly state the site is informational and does not itself constitute an offer. |
| WildBrain Content Sales | WildBrain says it sells kids' and family content to streaming platforms, on-demand services, broadcasters and home-entertainment companies worldwide, with a public content catalogue and screener site. | Direct kids/cartoon supplier candidate for family programming. | Specific rights to any branded property, territory, business model or episode count must be negotiated. |
| Fremantle Distribution & Rights | Fremantle describes more than 40,000 hours of formats and finished programmes, with rights available across regions and platforms, and a buyer screening website. | Strong route for international series, factual, entertainment and drama catalogue. | The overall library figure is not the number of titles available to ALFAMVIES in Italy. Request title-level avails. |
| Cineverse Licensing | Cineverse has a dedicated content-licensing inquiry page. | Worth a category-specific request for genre films, anime and specialist content. | The public licensing page does not itself prove a VOD title count, Italy slate or delivery API. |
| RightsTrade | Buyers can register free and are approved after company review; after buyer approval, the avails search supports filters for acquisition regions, rights groups, genres and project types. Its FAQ says emerging companies may request buyer status by explaining acquisition history or plans. | A concrete route for ALFAMVIES to establish a vetted buyer account and discover title-by-title film/TV offers. | Buyer approval does not grant rights; each seller's chain of title, Italy rights, terms and delivery obligations remain separate. |

### Public contact and onboarding routes

- Allrites: [buyer programme and demo request](https://www.allrites.com/buyer)
- SoFast: [VOD catalogue request](https://www.sofast.tv/vod/)
- Filmhub: [buyer contact](https://filmhub.com/contact/buyer) and [channel onboarding](https://help.filmhub.com/channel-onboarding-guide)
- AniBiz: [licensee registration](https://anibiz.com/sign-up) and [official contact information](https://anibiz.com/about)
- Toei Animation Europe: [EMEA contact page](https://www.toei-animation.com/contact/)
- BBC Studios Sales: [request catalogue access](https://sales.bbcstudios.com/) and [sales contacts](https://sales.bbcstudios.com/contact)
- WildBrain: [content sales contact](https://www.wildbrain.com/content/content-sales)
- Fremantle: [Distribution & Rights](https://fremantle.com/distribution)
- Cineverse: [licensing information request](https://explore.cineverse.com/licensing/info-request/)
- Vuulr: [buyer marketplace](https://vuulr.com/buy/)
- RightsTrade: [buyer registration and FAQs](https://rightstrade.com/faqs/). Its buyer-status FAQ gives `info@rightstrade.com` for emerging companies.

Do not create accounts or submit forms using a fictitious legal entity or contact identity. Buyer onboarding must use ALFAMVIES' real operating entity and contact details.
