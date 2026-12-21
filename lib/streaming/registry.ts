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
    title: "Film",
    summary: "Disponibili metadati per la scoperta dei film. La riproduzione nel player è limitata alle fonti che dichiarano l’audio italiano e superano i controlli sulle tracce."
  },
  {
    id: "series",
    title: "Serie TV",
    summary: "Sono disponibili i metadati delle serie TV. La riproduzione degli episodi richiede un feed autorizzato che dichiari l’audio italiano e offra tracce corrispondenti."
  },
  {
    id: "anime",
    title: "Anime",
    summary: "La scoperta degli anime è disponibile. La riproduzione è limitata alle fonti autorizzate che dichiarano l’audio italiano; i soli elenchi di doppiaggi nei metadati non sono stream riproducibili."
  },
  {
    id: "cartoon",
    title: "Cartoni",
    summary: "La scoperta dei cartoni è disponibile. La riproduzione richiede un feed autorizzato che dichiari l’audio italiano e fornisca una traccia audio leggibile dal browser."
  },
  {
    id: "documentary",
    title: "Documentari",
    summary: "Sono disponibili metadati e alcuni documentari con licenza aperta. Per cataloghi più ampi di contenuti documentaristici serve un distributore."
  },
  {
    id: "live-tv",
    title: "TV in diretta",
    summary: "La piattaforma supporta provider di canali in diretta, ma non è ancora collegato alcun feed autorizzato."
  },
  {
    id: "sports",
    title: "Sport",
    summary: "Gli eventi sportivi in diretta e on demand richiedono diritti specifici per competizione, territorio ed evento. Non è collegato alcun feed sportivo."
  },
  {
    id: "music",
    title: "Musica e concerti",
    summary: "La riproduzione di videoclip e concerti richiede autorizzazioni di etichette, editori, artisti o distributori. Non è collegato alcun feed con diritti musicali."
  },
  {
    id: "games",
    title: "Giochi",
    summary: "La scoperta dei giochi e il cloud gaming richiedono un’integrazione separata. Non è collegato alcun provider di streaming per i giochi."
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
      "streamarrfs-gateway",
      "Streamarrfs HTTP gateway",
      partnerReady && partnerId === "streamarrfs-gateway" ? "connected-unverified" : "partner-required",
      partnerReady && partnerId === "streamarrfs-gateway",
      ["movie", "series", "anime", "cartoon", "documentary"],
      ["catalogue", "playback", "on-demand"],
      partnerReady && partnerId === "streamarrfs-gateway"
        ? "The Streamarrfs gateway feed is configured. It exposes only reviewed files from a mounted filesystem; rights, Italian audio and browser playback still require verification."
        : "A read-only HTTP Range bridge can expose reviewed MP4/WebM files already mounted by Streamarrfs. It does not discover titles, grant rights or configure torrent indexers.",
      partnerReady && partnerId === "streamarrfs-gateway"
        ? "Test an Italian film and exact episode, HTTP Range seeking, exposed audio tracks and title-level entitlement before launch."
        : "Deploy services/streamarrfs-gateway beside a Streamarrfs host, supply a reviewed catalogue, and configure the ALFAMVIES partner-feed variables.",
      "https://github.com/puttyman/streamarrfs"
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
