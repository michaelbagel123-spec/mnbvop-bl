import { tmdbConfigured } from "@/lib/tmdb";
import { vimeoOttConfigured } from "@/lib/vimeo-ott";
import type {
  CategoryCoverage,
  EntertainmentCategory,
  ProviderDescriptor,
  ProviderStatus
} from "@/lib/streaming/contracts";
import { playbackAdapters } from "@/lib/streaming/adapters";
import { partnerFeedConfigured, partnerFeedProviderId } from "@/lib/streaming/adapters/partner-feed";
import { stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";

const allCategories: Array<{ id: EntertainmentCategory; title: string; summary: string }> = [
  {
    id: "movie",
    title: "Movies",
    summary: "Broad metadata discovery. In-player playback is limited to verified open-licence files and any public catalogue the operator is authorised to connect."
  },
  {
    id: "series",
    title: "TV series",
    summary: "Series metadata is available. Full-season and episode playback needs an authorised episodic VOD feed."
  },
  {
    id: "anime",
    title: "Anime",
    summary: "Anime discovery is available, but a dedicated licensed anime playback catalogue is not connected. Vidy's documented embed is held for rights and supplier review."
  },
  {
    id: "cartoon",
    title: "Cartoons",
    summary: "Animation metadata and a limited set of openly licensed videos can be found. A broad children's animation catalogue needs distribution rights."
  },
  {
    id: "documentary",
    title: "Documentaries",
    summary: "Metadata discovery and some openly licensed documentary videos are available. Larger factual-entertainment catalogues need a distributor."
  },
  {
    id: "live-tv",
    title: "Live TV",
    summary: "The platform has a live-channel provider slot, but no authorised channel feed is connected yet."
  },
  {
    id: "sports",
    title: "Sports",
    summary: "Live and replay sports require competition, territory and event-specific rights. No sports feed is connected."
  },
  {
    id: "music",
    title: "Music & concerts",
    summary: "Music-video and concert playback needs label, publisher, performer or distributor permissions. No external music rights feed is connected."
  },
  {
    id: "games",
    title: "Games",
    summary: "Game discovery and cloud-play delivery are a separate provider integration. No game-streaming provider is connected."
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
  const commons = playbackAdapters.find((adapter) => adapter.id === "wikimedia-commons");
  const vimeoReady = vimeoOttConfigured();
  const tmdbReady = tmdbConfigured();
  const partnerReady = partnerFeedConfigured();
  const partnerId = partnerFeedProviderId();
  const stremioReady = stremioAddonConfigured();

  return [
    provider(
      "wikimedia-commons",
      "Wikimedia Commons",
      commons?.configured() ? "integrated" : "needs-configuration",
      Boolean(commons?.configured()),
      ["movie", "anime", "cartoon", "documentary"],
      ["catalogue", "playback", "on-demand"],
      "Direct MP4/WebM playback for files that pass ALFAMVIES' licence, attribution, host and media checks. Uploader-supplied licence metadata still needs review.",
      "No account setup is required for the public API; review each file's licence before commercial use.",
      "https://commons.wikimedia.org/"
    ),
    provider(
      "vimeo-ott",
      "Vimeo OTT",
      vimeoReady ? "integrated" : "needs-configuration",
      vimeoReady,
      ["movie", "series"],
      ["catalogue", "playback", "on-demand"],
      "Search and in-page embeds for public videos in an operator-owned or authorised Vimeo OTT catalogue.",
      vimeoReady ? "Only publish videos that the account holder is authorised to distribute." : "A Vimeo OTT API credential for an authorised catalogue is required.",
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
      ["movie", "series"],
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
      ["movie", "series", "documentary", "cartoon", "live-tv", "sports"],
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
      ["movie", "series", "documentary", "cartoon", "live-tv", "sports"],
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
