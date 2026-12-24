import { tmdbConfigured } from "@/lib/tmdb";
import type {
  CategoryCoverage,
  EntertainmentCategory,
  ProviderDescriptor,
  ProviderStatus
} from "@/lib/streaming/contracts";
import { partnerFeedConfigured, partnerFeedProviderId } from "@/lib/streaming/adapters/partner-feed";
import { stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";

const allCategories: Array<{ id: EntertainmentCategory; title: string; summary: string }> = [
  {
    id: "movie",
    title: "Movies",
    summary: "Movie discovery metadata is available. In-player playback is limited to sources that declare Italian audio and pass audio-track checks."
  },
  {
    id: "series",
    title: "TV Shows",
    summary: "TV show metadata is available. Episode playback requires an authorised feed that declares Italian audio and provides matching audio tracks."
  },
  {
    id: "anime",
    title: "Anime",
    summary: "Anime discovery is available. Playback is limited to authorised sources that declare Italian audio; dub listings in metadata alone are not playable streams."
  },
  {
    id: "cartoon",
    title: "Cartoons",
    summary: "Cartoon discovery is available. Playback requires an authorised feed that declares Italian audio and provides an audio track readable by the browser."
  },
  {
    id: "documentary",
    title: "Documentaries",
    summary: "Metadata and some openly licensed documentaries are available. A distributor is needed for a larger documentary catalogue."
  },
  {
    id: "live-tv",
    title: "Live TV",
    summary: "The platform supports live-channel providers, but no authorised feed is connected yet."
  },
  {
    id: "sports",
    title: "Sports",
    summary: "Live and on-demand sports require specific rights for each competition, territory and event. No sports feed is connected."
  },
  {
    id: "music",
    title: "Music & Concerts",
    summary: "Music videos and concerts require authorisation from labels, publishers, artists or distributors. No music-rights feed is connected."
  },
  {
    id: "games",
    title: "Games",
    summary: "Game discovery and cloud gaming require a separate integration. No game-streaming provider is connected."
  }
];

function provider(
  id: string,
  name: string,
  status: ProviderStatus,
  configured: boolean,
  categories: EntertainmentCategory[],
  capabilities: ProviderDescriptor["capabilities"],
  description: string,
  nextStep: string,
  website?: string
): ProviderDescriptor {
  return { id, name, status, configured, categories, capabilities, description, nextStep, website };
}

export function getProviderDirectory(): ProviderDescriptor[] {
  const tmdbReady = tmdbConfigured();
  const partnerReady = partnerFeedConfigured();
  const partnerId = partnerFeedProviderId();
  const stremioReady = stremioAddonConfigured();

  return [
    provider(
      "wikimedia-commons",
      "Wikimedia Commons",
      "metadata-only",
      true,
      ["movie", "anime", "cartoon", "documentary"],
      ["catalogue"],
      "Open-licence media metadata only. Commons does not reliably declare spoken-audio language per file, so it is not enabled as an Italian-only playback source.",
      "Use a reviewed supplier feed that declares Italian audio and exposes an inspectable media rendition before enabling playback.",
      "https://commons.wikimedia.org/"
    ),
    provider(
      "vimeo-ott",
      "Vimeo OTT",
      "review-required",
      false,
      ["movie", "series"],
      ["catalogue"],
      "Vimeo OTT iframe embeds do not let ALFAMVIES verify or enforce the audio track, so they are disabled in the Italian-only player.",
      "Only reconnect through an authorised media delivery interface that exposes Italian audio renditions to the ALFAMVIES player.",
      "https://vimeo.com/ott"
    ),
    provider(
      "tmdb",
      "TMDB",
      "metadata-only",
      tmdbReady,
      ["movie", "series", "anime", "cartoon", "documentary"],
      ["catalogue"],
      "Discovery metadata, artwork, ratings and regional streaming-provider listings. TMDB does not provide the video stream.",
      "Review TMDB's API terms; a commercial product may need a separate licence.",
      "https://www.themoviedb.org/"
    ),
    provider(
      "cinemeta",
      "Cinemeta",
      "metadata-only",
      true,
      ["movie", "series", "anime", "cartoon", "documentary"],
      ["catalogue"],
      "No-key movie and series metadata fallback. It is not a video host or playback supplier.",
      "Continue to treat results as metadata until a separately authorised stream is resolved.",
      "https://github.com/Stremio/stremio-addons"
    ),
    provider(
      "anilist",
      "AniList",
      "metadata-only",
      true,
      ["anime"],
      ["catalogue"],
      "Public anime metadata, posters, summaries, formats and popularity. AniList does not provide video streams.",
      "Use it for anime discovery; connect a separately authorised anime playback catalogue for in-player viewing.",
      "https://anilist.co/"
    ),
    provider(
      "vidy-embed",
      "Vidy embed player (1Flow's player)",
      "review-required",
      false,
      ["movie", "series", "anime"],
      ["playback", "on-demand"],
      "Vidy publishes movie, TV and anime iframe routes. Its public docs do not establish content rights, commercial reuse permission or service guarantees, so it is not enabled as a playback provider.",
      "Obtain written permission and verify content rights, allowed territories, reliability and embed terms before activation.",
      "https://www.vidy.st/"
    ),
    provider(
      "pluto-tv",
      "Pluto TV VOD",
      partnerReady && partnerId === "pluto-tv" ? "connected-unverified" : "partner-required",
      partnerReady && partnerId === "pluto-tv",
      ["movie", "series", "anime", "cartoon"],
      ["catalogue", "playback", "on-demand"],
      partnerReady && partnerId === "pluto-tv"
        ? "A Pluto TV partner-feed configuration is present. Playback remains subject to title-level Italy rights, feed checks and browser DRM compatibility."
        : "Pluto's public M3U and Kodi projects demonstrate on-demand catalogue and playback workflows, but no authorised ALFAMVIES VOD feed is connected. The adapter slot supports approved HLS/DASH delivery and Widevine licence endpoints.",
      partnerReady && partnerId === "pluto-tv"
        ? "Test one Italian movie and one exact episode, including the Widevine licence flow and Italian audio rendition."
        : "Obtain Pluto-approved VOD feed access for Italy, including title/episode IDs, stream delivery, DRM licence details and Italian audio metadata.",
      "https://pluto.tv/"
    ),
    provider(
      "sofast",
      "SoFast",
      partnerReady && partnerId === "sofast" ? "connected-unverified" : "partner-required",
      partnerReady && partnerId === "sofast",
      ["movie", "series", "anime", "documentary", "cartoon", "live-tv", "sports"],
      ["catalogue", "playback", "live", "on-demand"],
      partnerReady && partnerId === "sofast"
        ? "SoFast feed settings are present. The feed is not independently verified; rows appear only when they pass territory and rights checks."
        : "Commercial VOD and FAST-channel supplier candidate. No ALFAMVIES contract, feed or entitlement has been established.",
      partnerReady && partnerId === "sofast"
        ? "Verify the supplier agreement, Italian entitlements, stream access, CORS and in-player playback before launch."
        : "Negotiate content rights, territory coverage, delivery format, feed/API access and commercial terms.",
      "https://www.sofast.tv/catalogue/"
    ),
    provider(
      "fast-channels-tv",
      "FAST Channels TV",
      partnerReady && partnerId === "fast-channels-tv" ? "connected-unverified" : "partner-required",
      partnerReady && partnerId === "fast-channels-tv",
      ["movie", "series", "anime", "documentary", "cartoon", "live-tv", "sports"],
      ["catalogue", "playback", "live", "on-demand"],
      partnerReady && partnerId === "fast-channels-tv"
        ? "FAST Channels TV feed settings are present. The feed is not independently verified; rows appear only when they pass territory and rights checks."
        : "FAST/VOD supplier candidate. No ALFAMVIES content agreement or technical feed is connected.",
      partnerReady && partnerId === "fast-channels-tv"
        ? "Verify the supplier agreement, Italian entitlements, stream access, CORS and in-player playback before launch."
        : "Confirm catalogue, territory rights, player/feed options and platform distribution terms.",
      "https://fastchannelstv.com/"
    ),
    provider(
      "stremio-addons",
      "Operator-allowlisted Stremio add-ons",
      stremioReady ? "connected-unverified" : "needs-configuration",
      stremioReady,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Search and resolve movie and episodic streams from operator-allowlisted Stremio add-ons. Only direct MP4/WebM files and HLS manifests on explicitly allowed HTTPS hosts are accepted; torrent hashes and external embeds are ignored.",
      stremioReady
        ? "Test Italian audio renditions title by title and check the matching supplier/territory entitlement before public launch."
        : "Configure ALFAMVIES_STREMIO_ADDONS_JSON with a reviewed add-on manifest, exact media hosts, territory and entitlement reference.",
      "https://github.com/Stremio/stremio-addons"
    ),
    provider(
      "mammamia-stremio",
      "MammaMia (GitHub)",
      "review-required",
      false,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Community Stremio resolver candidate from GitHub. It is not connected; returned streams must be checked for browser-ready delivery, Italian audio, title-level rights and permitted use.",
      "Review the repository and test only with a rights-cleared title. Configure through the existing allowlisted Stremio adapter only after the media hosts and Italian audio are verified.",
      "https://github.com/UrloMythus/MammaMia"
    ),
    provider(
      "toastflix-stremio",
      "ToastFlix Sidecar (GitHub)",
      "review-required",
      false,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Community Stremio add-on candidate. Its companion audio-playlist sidecar is not a general media resolver and is not part of the ALFAMVIES runtime.",
      "Review the add-on separately from its sidecar. Verify rights, browser-ready playback URLs and Italian audio before considering the existing allowlisted adapter.",
      "https://github.com/qwertyuiop8899/toastflix-sidecar"
    ),
    provider(
      "pezzottio-stremio",
      "Pezzottio / Pezz (GitHub)",
      "review-required",
      false,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Community Stremio resolver candidate with proxy-dependent paths. Only direct browser-ready streams could fit the current adapter; proxy-dependent flows are unsupported.",
      "Review the repository and verify a permitted direct stream, Italian audio and title-level rights. Do not enable proxy or header workarounds.",
      "https://github.com/manuel09/pezz"
    ),
    provider(
      "stremify-stremio",
      "Stremify (GitHub)",
      "review-required",
      false,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Archived community Stremio add-on candidate. It is not connected and should be treated as a low-priority compatibility reference, not a live provider.",
      "Check archive status, current manifest compatibility, rights and Italian audio before any test. No source is enabled by default.",
      "https://github.com/stremify/stremify"
    ),
    provider(
      "webstreamrmbg-stremio",
      "WebStreamrMBG (GitHub)",
      "review-required",
      false,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Community Stremio resolver candidate. Proxy, MediaFlow and special-header results are outside the current browser-ready adapter contract.",
      "Review direct HTTPS MP4/WebM, HLS or clear DASH results only, then verify title-level rights and an Italian audio track before configuration.",
      "https://github.com/newman2x/WebStreamrMBG"
    ),
    provider(
      "sports-rights-partners",
      "Sports rights holders / distributors",
      "partner-required",
      false,
      ["sports"],
      ["catalogue", "playback", "live", "on-demand"],
      "A category-specific adapter slot for authorised live events, replays and highlights.",
      "Secure event, competition, territory and replay rights, then connect the provider's feed/API."
    ),
    provider(
      "music-rights-partners",
      "Music video / concert licensors",
      "partner-required",
      false,
      ["music"],
      ["catalogue", "playback", "on-demand"],
      "A category-specific adapter slot for licensed music videos, concerts and performances.",
      "Secure label, publisher, performer and territory permissions, then connect the provider's catalogue."
    ),
    provider(
      "game-publishers",
      "Game publishers / cloud gaming",
      "partner-required",
      false,
      ["games"],
      ["catalogue", "playback"],
      "A category-specific adapter slot for game discovery and permitted cloud-play experiences.",
      "Choose a distribution model and integrate an authorised publisher or cloud-gaming API."
    )
  ];
}

export function getCategoryCoverage(): CategoryCoverage[] {
  const providers = getProviderDirectory();
  return allCategories.map((category) => {
    const matching = providers.filter((entry) => entry.categories.includes(category.id));
    const playbackProviders = matching
      .filter((entry) => (entry.status === "integrated" || entry.status === "connected-unverified") && entry.capabilities.includes("playback"))
      .map((entry) => entry.name);
    const metadataProviders = matching
      .filter((entry) => entry.status === "metadata-only")
      .map((entry) => entry.name);
    const partnerTargets = matching
      .filter((entry) => entry.status === "partner-required" || entry.status === "review-required")
      .map((entry) => entry.name);
    const status: CategoryCoverage["status"] = playbackProviders.length
      ? "limited-playback"
      : metadataProviders.length
        ? "catalogue-only"
        : "partner-required";

    return {
      id: category.id,
      title: category.title,
      status,
      summary: category.summary,
      playbackProviders,
      metadataProviders,
      partnerTargets
    };
  });
}
