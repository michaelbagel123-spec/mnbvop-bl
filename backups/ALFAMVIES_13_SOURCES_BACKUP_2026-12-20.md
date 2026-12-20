# ALFAMVIES — 13-source backup

**Snapshot source:** `michaelbagel123-spec/mnbvop-bl`  
**Branch at snapshot:** `main`  
**Commit:** `c9222b525869eda792c44385e20189c030486d88`  
**Snapshot date:** 2026-12-20  
**Backup branch:** `backup/alfamvies-13-sources-2026-12-20`

## What this backup contains

This file preserves the exact 13-entry provider directory and the key code paths that define and use it. The provider directory contains 13 entries, but they are not 13 universally playable video services. Actual availability depends on each entry's status, configuration, rights/territory checks, and browser compatibility.

### The 13 provider-directory entries

1. Wikimedia Commons — playback adapter
2. Vimeo OTT — authorised catalogue playback adapter
3. TMDB — metadata only
4. Cinemeta — metadata only
5. AniList — metadata only
6. Vidy embed player — review required; not enabled
7. Pluto TV VOD — partner feed required
8. SoFast — partner feed required
9. FAST Channels TV — partner feed required
10. Operator-allowlisted Stremio add-ons — reviewed configuration required
11. Sports rights holders / distributors — partner required
12. Music video / concert licensors — partner required
13. Game publishers / cloud gaming — partner required

### Important count distinction

The separate `lib/streamly-servers.ts` file defines **11 Streamly-compatible external embed endpoints**. Those 11 are preserved separately below; they are not the same thing as the 13 provider-directory entries above. Do not add/remove/replace either set just because their counts differ.

## Integration notes for a future website

- Treat `lib/streaming/registry.ts` as the authoritative provider directory snapshot.
- `lib/streaming/contracts.ts` defines the adapter and playback types.
- `lib/streaming/adapters/*` contains the current adapter implementations registered in the app. The directory includes metadata-only and partner-required entries that do not have their own playback adapter yet.
- The provider and search/watch API routes show how the existing Next.js app exposes discovery and playback resolution.
- Some adapters depend on helper modules elsewhere in the original repository; this archive preserves the registry and integration layer, not a complete standalone website build.
- No secrets or live environment-variable values are included. Configure credentials only in the target project's server-side secret settings.
- Do not describe a provider as working until it has been configured and a real browser playback test passes for an allowed title and territory.

## Exact source files

### `lib/streaming/registry.ts`

Source blob SHA: `66873518f5ce4418367767cfbda58cafb47bfd17`

```typescript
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
```

### `lib/streaming/contracts.ts`

Source blob SHA: `7bda19c116f650969d90e2ad16a27282798d5d84`

```typescript
export type EntertainmentCategory =
  | "movie"
  | "series"
  | "anime"
  | "cartoon"
  | "documentary"
  | "live-tv"
  | "sports"
  | "music"
  | "games";

export type StreamingMediaType = "movie" | "tv" | "live" | "audio" | "game";
export type PlaybackDelivery = "file" | "hls" | "dash" | "embed";

export type PlaybackContext = {
  season?: number;
  episode?: number;
  preferredAudioLanguage?: string;
};
export type RightsBasis = "open-license-declared" | "operator-managed-catalogue";

export type DrmPlayback = {
  system: "widevine";
  licenseUrl: string;
};

export type StreamingCatalogueItem = {
  id: string;
  providerId: string;
  category: EntertainmentCategory;
  mediaType: StreamingMediaType;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  playbackAvailable: boolean;
  rightsBasis: RightsBasis;
};

export type CaptionTrack = {
  language: string;
  label: string;
  format: "vtt";
  url: string;
};

/**
 * A supplier-attested, rights-cleared human-recorded dub.
 * renditionName must identify the corresponding audio track in the media.
 */
export type HumanDubTrack = {
  language: string;
  label: string;
  renditionName: string;
  recordingType: "human-recorded";
  rightsReference: string;
};

export type ResolvedPlayback = {
  providerId: string;
  itemId: string;
  delivery: PlaybackDelivery;
  url: string;
  mimeType?: string;
  drm?: DrmPlayback;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rightsBasis: RightsBasis;
  referenceUrl?: string;
  licenseName?: string;
  licenseUrl?: string;
  attribution?: string;
  captions?: CaptionTrack[];
  humanDubs?: HumanDubTrack[];
  mediaType?: "movie" | "tv" | "live";
};

export interface StreamingProviderAdapter {
  id: string;
  name: string;
  categories: readonly EntertainmentCategory[];
  configured(): boolean;
  search(query: string, category: EntertainmentCategory, limit?: number): Promise<StreamingCatalogueItem[]>;
  resolve(id: string, context?: PlaybackContext): Promise<ResolvedPlayback | null>;
}

export type ProviderStatus =
  | "integrated"
  | "needs-configuration"
  | "metadata-only"
  | "partner-required"
  | "review-required"
  | "connected-unverified";

export type ProviderDescriptor = {
  id: string;
  name: string;
  status: ProviderStatus;
  configured: boolean;
  categories: EntertainmentCategory[];
  capabilities: Array<"catalogue" | "playback" | "live" | "on-demand">;
  description: string;
  nextStep: string;
  website?: string;
};

export type CategoryCoverage = {
  id: EntertainmentCategory;
  title: string;
  status: "limited-playback" | "catalogue-only" | "partner-required";
  summary: string;
  playbackProviders: string[];
  metadataProviders: string[];
  partnerTargets: string[];
};
```

### `lib/streaming/adapters/index.ts`

Source blob SHA: `dc45ab44510917bcedf8c69662704ebf0c022bb5`

```typescript
import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter,
  PlaybackContext
} from "@/lib/streaming/contracts";
import { commonsAdapter } from "@/lib/streaming/adapters/commons";
import { vimeoOttAdapter } from "@/lib/streaming/adapters/vimeo-ott";
import { partnerFeedAdapter } from "@/lib/streaming/adapters/partner-feed";
import { stremioAddonAdapter } from "@/lib/streaming/adapters/stremio-addon";

export const playbackAdapters: readonly StreamingProviderAdapter[] = [
  commonsAdapter,
  vimeoOttAdapter,
  partnerFeedAdapter,
  stremioAddonAdapter
];

export async function searchPlayableCatalogue(
  query: string,
  category: EntertainmentCategory,
  limitPerProvider = 8
): Promise<StreamingCatalogueItem[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];

  const results = await Promise.all(playbackAdapters
    .filter((adapter) => adapter.configured() && adapter.categories.includes(category))
    .map(async (adapter) => {
      try {
        return await adapter.search(clean, category, limitPerProvider);
      } catch {
        return [];
      }
    }));

  const seen = new Set<string>();
  return results.flat().filter((item) => {
    const key = item.providerId + "|" + item.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function resolveProviderPlayback(id: string, context?: PlaybackContext): Promise<ResolvedPlayback | null> {
  const adapter = playbackAdapters.find((candidate) => {
    if (candidate.id === "wikimedia-commons") return id.startsWith("commons:");
    if (candidate.id === "vimeo-ott") return id.startsWith("vimeo:");
    if (candidate.id === "stremio-addons") return id.startsWith("stremio:");
    return candidate.id === "partner-feed" && id.startsWith("partner:");
  });
  if (!adapter || !adapter.configured()) return null;
  try {
    return await adapter.resolve(id, context);
  } catch {
    return null;
  }
}
```

### `lib/streaming/adapters/commons.ts`

Source blob SHA: `ae17242cd90f3833a9af2641634a9b7aa01689c9`

```typescript
import {
  getWikimediaCommonsFilm,
  searchWikimediaCommonsFilms
} from "@/lib/wikimedia-commons";
import type { CommonsCategory } from "@/lib/wikimedia-commons";
import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";

const categories = ["movie", "anime", "cartoon", "documentary"] as const satisfies readonly EntertainmentCategory[];

function isCommonsCategory(category: EntertainmentCategory): category is CommonsCategory {
  return categories.includes(category as (typeof categories)[number]);
}

export const commonsAdapter: StreamingProviderAdapter = {
  id: "wikimedia-commons",
  name: "Wikimedia Commons",
  categories,
  configured: () => true,

  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    if (!isCommonsCategory(category) || !query.trim()) return [];
    const films = await searchWikimediaCommonsFilms(query, category, limit);
    return films.map((film) => ({
      id: film.id,
      providerId: "wikimedia-commons",
      category,
      mediaType: "movie",
      title: film.title,
      year: film.year,
      overview: film.overview,
      poster: film.poster,
      playbackAvailable: true,
      rightsBasis: "open-license-declared"
    }));
  },

  async resolve(id): Promise<ResolvedPlayback | null> {
    const match = /^commons:(\d{1,12})$/.exec(id);
    if (!match) return null;
    const film = await getWikimediaCommonsFilm(match[1]);
    if (!film) return null;
    return {
      providerId: "wikimedia-commons",
      itemId: film.id,
      delivery: "file",
      url: film.videoUrl,
      mimeType: /\.webm(?:[?#]|$)/i.test(film.videoUrl) ? "video/webm" : "video/mp4",
      title: film.title,
      year: film.year,
      overview: film.overview,
      poster: film.poster,
      rightsBasis: "open-license-declared",
      referenceUrl: film.pageUrl,
      licenseName: film.licenseName,
      licenseUrl: film.licenseUrl,
      attribution: film.attribution
    };
  }
};
```

### `lib/streaming/adapters/vimeo-ott.ts`

Source blob SHA: `9d53a3e5450e8dceef55a5b1b7a19caf40e88f84`

```typescript
import {
  getVimeoPublicFilm,
  searchVimeoPublicFilms,
  vimeoOttConfigured
} from "@/lib/vimeo-ott";
import type {
  EntertainmentCategory,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";

const categories = ["movie", "series"] as const satisfies readonly EntertainmentCategory[];

export const vimeoOttAdapter: StreamingProviderAdapter = {
  id: "vimeo-ott",
  name: "Vimeo OTT",
  categories,
  configured: vimeoOttConfigured,

  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    if (!vimeoOttConfigured() || !categories.includes(category as (typeof categories)[number]) || !query.trim()) {
      return [];
    }
    const videos = await searchVimeoPublicFilms(query, limit);
    return videos.map((video) => ({
      id: video.id,
      providerId: "vimeo-ott",
      category,
      mediaType: category === "series" ? "tv" : "movie",
      title: video.title,
      year: video.year,
      overview: video.overview,
      poster: video.poster,
      playbackAvailable: true,
      rightsBasis: "operator-managed-catalogue"
    }));
  },

  async resolve(id): Promise<ResolvedPlayback | null> {
    const match = /^vimeo:(\d{1,12})$/.exec(id);
    if (!match || !vimeoOttConfigured()) return null;
    const video = await getVimeoPublicFilm(match[1]);
    if (!video) return null;
    return {
      providerId: "vimeo-ott",
      itemId: video.id,
      delivery: "embed",
      url: video.embedUrl,
      title: video.title,
      year: video.year,
      overview: video.overview,
      poster: video.poster,
      rightsBasis: "operator-managed-catalogue"
    };
  }
};
```

### `lib/streaming/adapters/partner-feed.ts`

Source blob SHA: `57c682e6ced60625e0666fb1b7b6755afdbb0330`

```typescript
import { regionCode } from "@/lib/tmdb";
import type { CaptionTrack, DrmPlayback, EntertainmentCategory, HumanDubTrack, PlaybackContext, ResolvedPlayback, StreamingCatalogueItem, StreamingProviderAdapter } from "@/lib/streaming/contracts";

type PartnerId = "sofast" | "fast-channels-tv" | "vubiquity" | "pluto-tv";
type PartnerEntry = {
  id: string;
  category: EntertainmentCategory;
  mediaType: "movie" | "tv" | "live";
  title: string;
  year: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  overview: string;
  poster: string | null;
  playback: { delivery: "file" | "hls" | "dash"; url: string; mimeType: string; drm?: DrmPlayback };
  referenceUrl: string;
  captions?: CaptionTrack[];
  humanDubs?: HumanDubTrack[];
  rights: { reference: string; territories: string[]; operatorApproved: true; validFrom?: string; validUntil?: string; attribution?: string };
};
type Feed = { schemaVersion: 1; providerId: PartnerId; entries: unknown[] };
const PROVIDERS = new Set<PartnerId>(["sofast", "fast-channels-tv", "vubiquity", "pluto-tv"]);
const CATEGORIES = new Set<EntertainmentCategory>(["movie", "series", "cartoon", "documentary", "live-tv", "sports"]);
const MAX_FEED_BYTES = 8 * 1024 * 1024;

function config() {
  const providerId = process.env.ALFAMVIES_PARTNER_PROVIDER_ID || "";
  const feedUrlValue = process.env.ALFAMVIES_PARTNER_FEED_URL || "";
  const token = process.env.ALFAMVIES_PARTNER_FEED_TOKEN || "";
  const entitlementsReviewed = process.env.ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED === "true";
  const allowedHosts = new Set((process.env.ALFAMVIES_PARTNER_ALLOWED_HOSTS || "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean));
  if (!PROVIDERS.has(providerId as PartnerId) || !feedUrlValue || !token || !allowedHosts.size || !entitlementsReviewed) return null;
  try {
    const feedUrl = new URL(feedUrlValue);
    if (feedUrl.protocol !== "https:" || feedUrl.username || feedUrl.password || !allowedHosts.has(feedUrl.hostname.toLowerCase())) return null;
    return { providerId: providerId as PartnerId, feedUrl, token, allowedHosts };
  } catch { return null; }
}

export function partnerFeedProviderId(): PartnerId | null { return config()?.providerId || null; }
export function partnerFeedConfigured(): boolean { return config() !== null; }

function allowedUrl(value: unknown, hosts: Set<string>): string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !hosts.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch { return null; }
}

function dateAllowed(value: unknown, now: number, lower: boolean): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string") return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && (lower ? now >= time : now <= time);
}

function parseEntry(value: unknown, hosts: Set<string>): PartnerEntry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const playback = raw.playback as Record<string, unknown> | undefined;
  const rights = raw.rights as Record<string, unknown> | undefined;
  if (typeof raw.id !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(raw.id)) return null;
  if (typeof raw.category !== "string" || !CATEGORIES.has(raw.category as EntertainmentCategory)) return null;
  if (!["movie", "tv", "live"].includes(String(raw.mediaType))) return null;
  if (typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 240) return null;
  if (typeof raw.overview !== "string" || raw.overview.length > 3000 || !playback || !rights) return null;
  const delivery = playback.delivery;
  const url = allowedUrl(playback.url, hosts);
  const referenceUrl = allowedUrl(raw.referenceUrl, hosts);
  const mimeType = typeof playback.mimeType === "string" ? playback.mimeType : "";
  if (!url || !referenceUrl) return null;
  if (delivery !== "file" && delivery !== "hls" && delivery !== "dash") return null;
  if (delivery === "file" && !["video/mp4", "video/webm"].includes(mimeType)) return null;
  if (delivery === "hls" && !["application/vnd.apple.mpegurl", "application/x-mpegURL"].includes(mimeType)) return null;
  if (delivery === "hls" && !/\.m3u8(?:$|[?#])/i.test(url)) return null;
  if (delivery === "dash" && (mimeType !== "application/dash+xml" || !/\.mpd(?:$|[?#])/i.test(url))) return null;

  let drm: DrmPlayback | undefined;
  if (playback.drm !== undefined) {
    if (!playback.drm || typeof playback.drm !== "object") return null;
    const rawDrm = playback.drm as Record<string, unknown>;
    const licenseUrl = allowedUrl(rawDrm.licenseUrl, hosts);
    if (rawDrm.system !== "widevine" || !licenseUrl) return null;
    drm = { system: "widevine", licenseUrl };
  }
  if (rights.operatorApproved !== true) return null;
  if (typeof rights.reference !== "string" || !rights.reference.trim() || rights.reference.length > 200) return null;
  if (!Array.isArray(rights.territories) || !rights.territories.every((item) => typeof item === "string")) return null;
  const territories = rights.territories.map((item) => item.toUpperCase());
  if (!territories.includes("*") && !territories.includes("WORLDWIDE") && !territories.includes(regionCode().toUpperCase())) return null;
  const now = Date.now();
  if (!dateAllowed(rights.validFrom, now, true) || !dateAllowed(rights.validUntil, now, false)) return null;
  const category = raw.category as EntertainmentCategory;
  const mediaType = raw.mediaType as PartnerEntry["mediaType"];
  const season = typeof raw.season === "number" && Number.isInteger(raw.season) && raw.season >= 1 && raw.season <= 9999
    ? raw.season : undefined;
  const episode = typeof raw.episode === "number" && Number.isInteger(raw.episode) && raw.episode >= 1 && raw.episode <= 9999
    ? raw.episode : undefined;
  if (mediaType === "tv" && (season === undefined || episode === undefined)) return null;
  if (mediaType !== "tv" && (season !== undefined || episode !== undefined)) return null;
  if (raw.captions !== undefined && !Array.isArray(raw.captions)) return null;
  const rawCaptions = Array.isArray(raw.captions) ? raw.captions : [];
  if (rawCaptions.length > 12) return null;
  const captions: CaptionTrack[] = [];
  for (const value of rawCaptions) {
    if (!value || typeof value !== "object") return null;
    const caption = value as Record<string, unknown>;
    const language = typeof caption.language === "string" ? caption.language.trim() : "";
    const label = typeof caption.label === "string" ? caption.label.trim().slice(0, 80) : "";
    const captionUrl = allowedUrl(caption.url, hosts);
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) ||
        !label || caption.format !== "vtt" || !captionUrl) return null;
    captions.push({ language, label, format: "vtt", url: captionUrl });
  }

  if (raw.humanDubs !== undefined && !Array.isArray(raw.humanDubs)) return null;
  const rawHumanDubs = Array.isArray(raw.humanDubs) ? raw.humanDubs : [];
  if (rawHumanDubs.length > 32) return null;
  const humanDubs: HumanDubTrack[] = [];
  const humanDubKeys = new Set<string>();
  for (const value of rawHumanDubs) {
    if (!value || typeof value !== "object") return null;
    const dub = value as Record<string, unknown>;
    const language = typeof dub.language === "string" ? dub.language.trim() : "";
    const label = typeof dub.label === "string" ? dub.label.trim() : "";
    const renditionName = typeof dub.renditionName === "string" ? dub.renditionName.trim() : "";
    const rightsReference = typeof dub.rightsReference === "string" ? dub.rightsReference.trim() : "";
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) ||
        !label || label.length > 80 ||
        !renditionName || renditionName.length > 120 ||
        dub.recordingType !== "human-recorded" ||
        !rightsReference || rightsReference.length > 200) return null;
    const key = language.toLowerCase();
    if (humanDubKeys.has(key)) return null;
    humanDubKeys.add(key);
    humanDubs.push({ language, label, renditionName, recordingType: "human-recorded", rightsReference });
  }

  if ((category === "live-tv" || category === "sports") && (mediaType !== "live" || delivery !== "hls")) return null;
  if (category !== "live-tv" && category !== "sports" && mediaType === "live") return null;
  return {
    id: raw.id, category, mediaType,
    title: raw.title.trim(),
    year: typeof raw.year === "string" && /^\d{4}$/.test(raw.year) ? raw.year : "",
    season,
    episode,
    episodeTitle: typeof raw.episodeTitle === "string" ? raw.episodeTitle.trim().slice(0, 240) : undefined,
    overview: raw.overview,
    poster: allowedUrl(raw.poster, hosts),
    playback: { delivery, url, mimeType, drm },
    referenceUrl,
    captions: captions.length ? captions : undefined,
    humanDubs: humanDubs.length ? humanDubs : undefined,
    rights: {
      reference: rights.reference.trim(), territories, operatorApproved: true,
      validFrom: typeof rights.validFrom === "string" ? rights.validFrom : undefined,
      validUntil: typeof rights.validUntil === "string" ? rights.validUntil : undefined,
      attribution: typeof rights.attribution === "string" ? rights.attribution.slice(0, 500) : undefined
    }
  };
}

async function loadFeed(): Promise<PartnerEntry[]> {
  const settings = config();
  if (!settings) return [];
  try {
    let requestUrl = settings.feedUrl;
    let response: Response | null = null;
    for (let hop = 0; hop <= 3; hop += 1) {
      response = await fetch(requestUrl, {
        headers: {
          ...(requestUrl.hostname === settings.feedUrl.hostname
            ? { Authorization: "Bearer " + settings.token } : {}),
          Accept: "application/json",
          "User-Agent": "ALFAMVIES/1.0 partner-feed"
        },
        cache: "no-store", signal: AbortSignal.timeout(10000), redirect: "manual"
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get("location");
      if (!location || hop === 3) return [];
      const nextUrl = new URL(location, requestUrl);
      if (nextUrl.protocol !== "https:" || nextUrl.username || nextUrl.password ||
          !settings.allowedHosts.has(nextUrl.hostname.toLowerCase())) return [];
      // Never forward the supplier bearer token to another host.
      if (nextUrl.hostname.toLowerCase() !== settings.feedUrl.hostname.toLowerCase()) return [];
      requestUrl = nextUrl;
    }
    if (!response?.ok || response.status >= 300) return [];
    const length = Number(response.headers.get("content-length") || "0");
    if (length > MAX_FEED_BYTES) return [];
    const body = await response.text();
    if (new TextEncoder().encode(body).byteLength > MAX_FEED_BYTES) return [];
    const feed = JSON.parse(body) as Partial<Feed>;
    if (feed.schemaVersion !== 1 || feed.providerId !== settings.providerId || !Array.isArray(feed.entries)) return [];
    return feed.entries.map((entry) => parseEntry(entry, settings.allowedHosts)).filter((entry): entry is PartnerEntry => entry !== null);
  } catch { return []; }
}

export const partnerFeedAdapter: StreamingProviderAdapter = {
  id: "partner-feed",
  name: "Authorised partner feed",
  categories: Array.from(CATEGORIES),
  configured: partnerFeedConfigured,
  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    if (!partnerFeedConfigured() || !CATEGORIES.has(category) || !query.trim()) return [];
    const term = query.toLocaleLowerCase().trim();
    const entries = await loadFeed();
    const unique = new Map<string, PartnerEntry>();
    for (const entry of entries) {
      if (entry.category === category && entry.title.toLocaleLowerCase().includes(term) && !unique.has(entry.id)) {
        unique.set(entry.id, entry);
      }
    }
    return Array.from(unique.values())
      .slice(0, Math.max(1, Math.min(20, limit)))
      .map((entry) => ({
        id: "partner:" + partnerFeedProviderId() + ":" + entry.id, providerId: "partner-feed",
        category: entry.category, mediaType: entry.mediaType, title: entry.title, year: entry.year,
        overview: entry.overview, poster: entry.poster, playbackAvailable: true, rightsBasis: "operator-managed-catalogue" as const
      }));
  },
  async resolve(id, context?: PlaybackContext): Promise<ResolvedPlayback | null> {
    const match = /^partner:(sofast|fast-channels-tv|vubiquity|pluto-tv):([a-zA-Z0-9._:-]{1,128})$/.exec(id);
    if (!match || !partnerFeedConfigured() || match[1] !== partnerFeedProviderId()) return null;
    const wantedSeason = Math.min(9999, Math.max(1, Math.floor(context?.season || 1)));
    const wantedEpisode = Math.min(9999, Math.max(1, Math.floor(context?.episode || 1)));
    const entry = (await loadFeed()).find((candidate) =>
      candidate.id === match[2] &&
      (candidate.mediaType !== "tv" || (candidate.season === wantedSeason && candidate.episode === wantedEpisode))
    );
    if (!entry) return null;
    return {
      providerId: "partner-feed", itemId: entry.id, delivery: entry.playback.delivery, url: entry.playback.url,
      mimeType: entry.playback.mimeType, drm: entry.playback.drm, title: entry.episodeTitle || entry.title, year: entry.year, overview: entry.overview, poster: entry.poster,
      mediaType: entry.mediaType,
      rightsBasis: "operator-managed-catalogue", referenceUrl: entry.referenceUrl,
      licenseName: "Partner entitlement: " + entry.rights.reference, attribution: entry.rights.attribution,
      captions: entry.captions,
      humanDubs: entry.humanDubs
    };
  }
};
```

### `lib/streaming/adapters/stremio-addon.ts`

Source blob SHA: `f8825af38b4bd1438a1f15b0bcc7ec39f5f10924`

```typescript
import type {
  EntertainmentCategory,
  PlaybackContext,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";
import { regionCode } from "@/lib/tmdb";

type AddonConfig = {
  id: string;
  name: string;
  manifestUrl: URL;
  baseUrl: URL;
  allowedHosts: Set<string>;
  rightsReference: string;
  territories: string[];
};

type AddonManifest = {
  id?: string;
  name?: string;
  types?: string[];
  idPrefixes?: string[];
  catalogs?: Array<{
    type?: string;
    id?: string;
    name?: string;
    extra?: Array<{ name?: string; isRequired?: boolean }>;
  }>;
};

type StremioMeta = {
  id?: string;
  type?: string;
  name?: string;
  releaseInfo?: string;
  year?: number | string;
  description?: string;
  overview?: string;
  poster?: string;
};

type StremioStream = {
  name?: string;
  title?: string;
  description?: string;
  language?: string;
  url?: string;
  type?: string;
  behaviorHints?: { mimeType?: string; notWebReady?: boolean; proxyHeaders?: unknown };
};

type CacheEntry = { expiresAt: number; value: unknown };

const MAX_ADDONS = 4;
const MAX_JSON_BYTES = 1_500_000;
const REQUEST_TIMEOUT_MS = 7_000;
const manifestCache = new Map<string, CacheEntry>();
const catalogueCache = new Map<string, CacheEntry>();
const streamCache = new Map<string, CacheEntry>();
const itemCache = new Map<string, { item: StreamingCatalogueItem; expiresAt: number }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function parseAddonConfig(): AddonConfig[] {
  if (process.env.ALFAMVIES_STREMIO_ADDONS_REVIEWED !== "true") return [];
  const raw = process.env.ALFAMVIES_STREMIO_ADDONS_JSON || "";
  if (!raw || raw.length > 24_000) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const region = (process.env.STREAMING_REGION || regionCode() || "IT").toUpperCase();
  const result: AddonConfig[] = [];

  for (const value of parsed.slice(0, MAX_ADDONS)) {
    if (!isRecord(value) || value.operatorApproved !== true) continue;
    const id = cleanText(value.id, 48);
    const name = cleanText(value.name, 100);
    const manifestRaw = cleanText(value.manifestUrl, 2048);
    const rightsReference = cleanText(value.rightsReference, 200);
    const territories = Array.isArray(value.territories)
      ? value.territories.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.toUpperCase())
      : [];

    if (!/^[a-zA-Z0-9._-]{1,48}$/.test(id) || !name || !rightsReference || !territories.length) continue;
    if (!territories.includes("*") && !territories.includes("WORLDWIDE") && !territories.includes(region)) continue;

    const rawHosts = Array.isArray(value.allowedHosts)
      ? value.allowedHosts.filter((entry): entry is string => typeof entry === "string")
      : [];
    const allowedHosts = new Set(
      rawHosts.map((host) => host.trim().toLowerCase()).filter((host) =>
        host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(host)
      )
    );

    try {
      const manifestUrl = new URL(manifestRaw);
      if (manifestUrl.protocol !== "https:" || manifestUrl.username || manifestUrl.password) continue;
      if (!allowedHosts.has(manifestUrl.hostname.toLowerCase())) continue;
      if (!allowedHosts.size) continue;
      const baseUrl = new URL("./", manifestUrl);
      result.push({
        id,
        name,
        manifestUrl,
        baseUrl,
        allowedHosts,
        rightsReference,
        territories
      });
    } catch {
      continue;
    }
  }

  return result;
}

export function stremioAddonConfigured(): boolean {
  return parseAddonConfig().length > 0;
}

function allowedUrl(raw: unknown, hosts: Set<string>): URL | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (!hosts.has(url.hostname.toLowerCase())) return null;
    return url;
  } catch {
    return null;
  }
}

async function fetchJson(url: URL, hosts: Set<string>): Promise<unknown | null> {
  if (!allowedUrl(url.toString(), hosts)) return null;

  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "ALFAMVIES/1.0 Stremio-addon-adapter"
      },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    // Redirects are rejected so a provider cannot redirect the server to an arbitrary host.
    if (!response.ok || response.status >= 300 || !response.body) return null;
    const declaredLength = Number(response.headers.get("content-length") || "0");
    if (declaredLength > MAX_JSON_BYTES) return null;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;

    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_JSON_BYTES) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    body += decoder.decode();
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

async function cachedJson(
  cache: Map<string, CacheEntry>,
  key: string,
  url: URL,
  hosts: Set<string>,
  ttlMs: number
): Promise<unknown | null> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const value = await fetchJson(url, hosts);
  if (value === null) return null;
  if (cache.size > 80) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

async function loadManifest(addon: AddonConfig): Promise<AddonManifest | null> {
  const value = await cachedJson(
    manifestCache,
    addon.manifestUrl.toString(),
    addon.manifestUrl,
    addon.allowedHosts,
    5 * 60_000
  );
  if (!isRecord(value) || (!Array.isArray(value.catalogs) && !Array.isArray(value.types))) return null;
  return value as AddonManifest;
}

function getCatalogUrl(addon: AddonConfig, type: string, catalogId: string, query: string): URL | null {
  try {
    const url = new URL("catalog/" + encodeURIComponent(type) + "/" + encodeURIComponent(catalogId) + ".json", addon.baseUrl);
    url.searchParams.set("search", query);
    return allowedUrl(url.toString(), addon.allowedHosts) ? url : null;
  } catch {
    return null;
  }
}

function getMetaYear(meta: StremioMeta): string {
  const candidate = typeof meta.year === "number" || typeof meta.year === "string"
    ? String(meta.year)
    : cleanText(meta.releaseInfo, 80);
  const match = candidate.match(/\b(?:19|20)\d{2}\b/);
  return match?.[0] || "";
}

function manifestSupports(manifest: AddonManifest, type: "movie" | "series", metaId: string): boolean {
  const supportsType = Array.isArray(manifest.types)
    ? manifest.types.includes(type)
    : (manifest.catalogs || []).some((catalog) => catalog.type === type);
  if (!supportsType) return false;

  const prefixes = Array.isArray(manifest.idPrefixes)
    ? manifest.idPrefixes.filter((prefix) => typeof prefix === "string" && prefix.trim())
    : [];
  return !prefixes.length || prefixes.some((prefix) => metaId.toLowerCase().startsWith(prefix.toLowerCase()));
}

function getStreamsUrl(addon: AddonConfig, type: "movie" | "series", metaId: string, context?: PlaybackContext): URL | null {
  const season = Math.min(9999, Math.max(1, Math.floor(context?.season || 1)));
  const episode = Math.min(9999, Math.max(1, Math.floor(context?.episode || 1)));
  const streamId = type === "series" ? metaId + ":" + season + ":" + episode : metaId;
  try {
    const url = new URL("stream/" + type + "/" + encodeURIComponent(streamId) + ".json", addon.baseUrl);
    return allowedUrl(url.toString(), addon.allowedHosts) ? url : null;
  } catch {
    return null;
  }
}

const LANGUAGE_PRIMARY: Record<string, string> = {
  it: "it", ita: "it", italian: "it", italiano: "it",
  en: "en", eng: "en", english: "en",
  de: "de", deu: "de", ger: "de", german: "de", deutsch: "de",
  fr: "fr", fra: "fr", fre: "fr", french: "fr", francais: "fr", français: "fr",
  es: "es", spa: "es", spanish: "es", espanol: "es", español: "es",
  ru: "ru", rus: "ru", russian: "ru"
};

function languageKey(value: string): string {
  const clean = value.trim().toLowerCase().replace(/_/g, "-");
  const base = clean.split("-")[0];
  return LANGUAGE_PRIMARY[clean] || LANGUAGE_PRIMARY[base] || base;
}

function preferredStreamScore(stream: StremioStream, preferredLanguage: string): number {
  const preferred = languageKey(preferredLanguage || "it");
  if (stream.language && languageKey(stream.language) === preferred) return 3;

  const aliases = Object.entries(LANGUAGE_PRIMARY)
    .filter((entry) => entry[1] === preferred)
    .map((entry) => entry[0])
    .filter((alias) => alias.length >= 3);
  const hints = [stream.name, stream.title, stream.description]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase();
  return aliases.some((alias) => new RegExp("(^|[^a-z])" + alias + "([^a-z]|$)", "i").test(hints)) ? 2 : 0;
}

function mapCategory(category: EntertainmentCategory): "movie" | "series" | null {
  if (category === "movie") return "movie";
  if (category === "series") return "series";
  return null;
}

function makeItemId(addonId: string, type: "movie" | "series", metaId: string): string {
  return "stremio:" + addonId + ":" + type + ":" + encodeURIComponent(metaId);
}

async function getMeta(addon: AddonConfig, type: "movie" | "series", metaId: string): Promise<StremioMeta | null> {
  try {
    const url = new URL("meta/" + type + "/" + encodeURIComponent(metaId) + ".json", addon.baseUrl);
    const value = await cachedJson(
      catalogueCache,
      "meta:" + url.toString(),
      url,
      addon.allowedHosts,
      3 * 60_000
    );
    if (!isRecord(value) || !isRecord(value.meta)) return null;
    return value.meta as StremioMeta;
  } catch {
    return null;
  }
}

export function getStreamUrl(stream: StremioStream, hosts: Set<string>): { url: string; delivery: "file" | "hls" | "dash"; mimeType: string } | null {
  if (stream.behaviorHints?.notWebReady || stream.behaviorHints?.proxyHeaders) return null;
  const url = allowedUrl(stream.url, hosts);
  if (!url) return null;

  const mimeType = cleanText(stream.type, 100) || cleanText(stream.behaviorHints?.mimeType, 100);
  const path = url.pathname.toLowerCase();

  if (path.endsWith(".m3u8") || /mpegurl/i.test(mimeType)) {
    return { url: url.toString(), delivery: "hls", mimeType: "application/vnd.apple.mpegurl" };
  }
  if (path.endsWith(".mp4") || mimeType === "video/mp4") {
    return { url: url.toString(), delivery: "file", mimeType: "video/mp4" };
  }
  if (path.endsWith(".webm") || mimeType === "video/webm") {
    return { url: url.toString(), delivery: "file", mimeType: "video/webm" };
  }
  if (path.endsWith(".mpd") || mimeType === "application/dash+xml") {
    return { url: url.toString(), delivery: "dash", mimeType: "application/dash+xml" };
  }

  // Torrent hashes, magnets, external pages, protected DASH and opaque embeds are intentionally not resolved.
  return null;
}

export async function searchStremioAddonsByExternalIds(
  externalIds: string[],
  category: EntertainmentCategory,
  details: { title: string; year: string; overview?: string; poster?: string | null },
  context?: PlaybackContext
): Promise<StreamingCatalogueItem[]> {
  const type = mapCategory(category);
  if (!type || !details.title.trim()) return [];

  const metaIds = Array.from(new Set(externalIds
    .map((value) => value.trim())
    .filter((value) => /^(?:tt\d{5,12}|tmdb:\d{1,12})$/i.test(value))
  )).slice(0, 4);
  if (!metaIds.length) return [];

  const results: StreamingCatalogueItem[] = [];
  for (const addon of parseAddonConfig()) {
    const manifest = await loadManifest(addon);
    if (!manifest) continue;

    for (const metaId of metaIds) {
      if (!manifestSupports(manifest, type, metaId)) continue;
      const url = getStreamsUrl(addon, type, metaId, context);
      if (!url) continue;

      const value = await cachedJson(streamCache, "streams:" + url.toString(), url, addon.allowedHosts, 20_000);
      const streams = isRecord(value) && Array.isArray(value.streams) ? value.streams : [];
      if (!streams.some((raw) => isRecord(raw) && getStreamUrl(raw as StremioStream, addon.allowedHosts))) continue;

      const id = makeItemId(addon.id, type, metaId);
      const item: StreamingCatalogueItem = {
        id,
        providerId: "stremio-addons",
        category,
        mediaType: type === "series" ? "tv" : "movie",
        title: cleanText(details.title, 240),
        year: cleanText(details.year, 4),
        overview: cleanText(details.overview, 3000),
        poster: allowedUrl(details.poster, addon.allowedHosts)?.toString() || null,
        playbackAvailable: true,
        rightsBasis: "operator-managed-catalogue"
      };
      if (itemCache.size > 160) {
        const oldest = itemCache.keys().next().value;
        if (oldest) itemCache.delete(oldest);
      }
      itemCache.set(id, { item, expiresAt: Date.now() + 10 * 60_000 });
      results.push(item);
      break;
    }
  }

  return results;
}

export const stremioAddonAdapter: StreamingProviderAdapter = {
  id: "stremio-addons",
  name: "Operator-allowlisted Stremio add-ons",
  categories: ["movie", "series"],
  configured: stremioAddonConfigured,

  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    const clean = query.trim().slice(0, 100);
    const type = mapCategory(category);
    if (!clean || !type) return [];

    const addons = parseAddonConfig();
    if (!addons.length) return [];

    const results: StreamingCatalogueItem[] = [];
    const resultLimit = Math.min(4, Math.max(1, limit));
    const seen = new Set<string>();

    // Sequential provider calls keep third-party load bounded and predictable.
    for (const addon of addons) {
      if (results.length >= resultLimit) break;
      const manifest = await loadManifest(addon);
      const catalogs = (manifest?.catalogs || []).filter((catalog) => {
        if (catalog.type !== type || !cleanText(catalog.id, 100)) return false;
        return Array.isArray(catalog.extra) && catalog.extra.some((extra) => extra.name === "search");
      });

      for (const catalog of catalogs.slice(0, 1)) {
        if (results.length >= resultLimit) break;
        const catalogId = cleanText(catalog.id, 100);
        const url = getCatalogUrl(addon, type, catalogId, clean);
        if (!url) continue;

        const value = await cachedJson(
          catalogueCache,
          "catalog:" + url.toString(),
          url,
          addon.allowedHosts,
          3 * 60_000
        );
        const metas = isRecord(value) && Array.isArray(value.metas) ? value.metas : [];

        for (const rawMeta of metas) {
          if (results.length >= resultLimit || !isRecord(rawMeta)) break;
          const meta = rawMeta as StremioMeta;
          const metaId = cleanText(meta.id, 512);
          const title = cleanText(meta.name, 240);
          if (!metaId || !title || (meta.type && meta.type !== type)) continue;

          const id = makeItemId(addon.id, type, metaId);
          if (seen.has(id)) continue;
          seen.add(id);

          const item: StreamingCatalogueItem = {
            id,
            providerId: "stremio-addons",
            category,
            mediaType: type === "series" ? "tv" : "movie",
            title,
            year: getMetaYear(meta),
            overview: cleanText(meta.description || meta.overview, 3000),
            poster: allowedUrl(meta.poster, addon.allowedHosts)?.toString() || null,
            // A catalogue hit is not proof that its stream route resolves for this title/episode.
            playbackAvailable: false,
            rightsBasis: "operator-managed-catalogue"
          };
          if (itemCache.size > 160) {
            const oldest = itemCache.keys().next().value;
            if (oldest) itemCache.delete(oldest);
          }
          itemCache.set(id, { item, expiresAt: Date.now() + 10 * 60_000 });
          results.push(item);
        }

        if (results.length > 0) break;
      }
    }

    return results;
  },

  async resolve(id: string, context?: PlaybackContext): Promise<ResolvedPlayback | null> {
    const match = /^stremio:([a-zA-Z0-9._-]{1,48}):(movie|series):(.+)$/.exec(id);
    if (!match) return null;

    const addonId = match[1];
    const type = match[2] as "movie" | "series";
    let metaId = "";
    try {
      metaId = decodeURIComponent(match[3]);
    } catch {
      return null;
    }
    if (!metaId || metaId.length > 512 || /[\u0000-\u001f]/.test(metaId)) return null;

    const addon = parseAddonConfig().find((candidate) => candidate.id === addonId);
    if (!addon) return null;

    const cachedEntry = itemCache.get(id);
    const cachedItem = cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry : undefined;
    if (cachedEntry && !cachedItem) itemCache.delete(id);
    const meta = cachedItem ? null : await getMeta(addon, type, metaId);
    const title = cachedItem?.item.title || cleanText(meta?.name, 240) || metaId;
    const year = cachedItem?.item.year || (meta ? getMetaYear(meta) : "");
    const overview = cachedItem?.item.overview || cleanText(meta?.description || meta?.overview, 3000);
    const poster = cachedItem?.item.poster || allowedUrl(meta?.poster, addon.allowedHosts)?.toString() || null;

    const streamUrl = getStreamsUrl(addon, type, metaId, context);
    if (!streamUrl) return null;
    const value = await cachedJson(streamCache, "streams:" + streamUrl.toString(), streamUrl, addon.allowedHosts, 20_000);
    const streams = isRecord(value) && Array.isArray(value.streams) ? value.streams : [];
    const preferredLanguage = context?.preferredAudioLanguage || "it";
    const rankedStreams = streams
      .filter(isRecord)
      .map((rawStream, index) => ({
        index,
        score: preferredStreamScore(rawStream as StremioStream, preferredLanguage),
        resolved: getStreamUrl(rawStream as StremioStream, addon.allowedHosts)
      }))
      .filter((entry) => entry.resolved !== null)
      .sort((a, b) => b.score - a.score || a.index - b.index);

    for (const entry of rankedStreams) {
      const resolved = entry.resolved;
      if (!resolved) continue;

      return {
        providerId: "stremio-addons",
        itemId: id,
        delivery: resolved.delivery,
        url: resolved.url,
        mimeType: resolved.mimeType,
        title,
        year,
        overview,
        poster,
        rightsBasis: "operator-managed-catalogue",
        referenceUrl: addon.manifestUrl.toString(),
        licenseName: "Operator-reviewed source entitlement: " + addon.rightsReference,
        mediaType: type === "series" ? "tv" : "movie"
      };
    }

    return null;
  }
};
```

### `app/api/providers/route.ts`

Source blob SHA: `adfe444089896c763dccfd2c44343b29f1a1c56d`

```typescript
import { NextResponse } from "next/server";
import { regionCode } from "@/lib/tmdb";
import { getCategoryCoverage, getProviderDirectory } from "@/lib/streaming/registry";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    region: regionCode(),
    categories: getCategoryCoverage(),
    providers: getProviderDirectory(),
    excludedSources: ["YouTube", "Internet Archive", "Jellyfin"]
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
```

### `app/api/search/route.ts`

Source blob SHA: `1dfc24306ae22c78ad9e0e4d0e2c4bbe5845c56a`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { CinemetaMovie, CinemetaType, searchCinemeta } from "@/lib/cinemeta";
import { searchAniListAnime } from "@/lib/anilist";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { searchPlayableCatalogue } from "@/lib/streaming/adapters";
import { getCategoryCoverage } from "@/lib/streaming/registry";

export const dynamic = "force-dynamic";

type Category = "all" | "movie" | "series" | "anime" | "cartoon" | "documentary" | "live-tv" | "sports" | "music" | "games";
type MediaType = "movie" | "tv" | "live";
type SearchItem = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  vote_average?: number;
  media_type?: MediaType;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
};

function normalize(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function searchAliases(query: string): string[] {
  const clean = query.trim().replace(/\s+/g, " ").slice(0, 100);
  if (!clean) return [];

  const variants = new Map<string, string>();
  const add = (value: string) => {
    const normalized = normalize(value);
    if (normalized && !variants.has(normalized)) variants.set(normalized, value);
  };

  add(clean);
  if (/^the\s+/i.test(clean)) add(clean.replace(/^the\s+/i, ""));

  const normalized = normalize(clean);
  if (!normalized.includes(" ")) {
    // Common singular/plural searches should still find a series whose official
    // title uses "The" and a plural form (for example, Simpson -> The Simpsons).
    if (normalized.length >= 4 && !normalized.endsWith("s")) {
      const plural = normalized + "s";
      add(plural);
      add("The " + plural);
    } else if (
      normalized.length >= 5 &&
      normalized.endsWith("s") &&
      !normalized.endsWith("ss") &&
      !normalized.endsWith("ies") &&
      !["news", "series", "sports", "status"].includes(normalized)
    ) {
      add("The " + normalized);
    }
  }

  return [...variants.values()].slice(0, 3);
}

function relevanceRank(title: string, queries: string[]): number {
  const normalizedTitle = normalize(title);
  let bestRank = 4;
  for (const query of queries) {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) continue;
    if (normalizedTitle === normalizedQuery) return 0;
    if (
      normalizedTitle.startsWith(normalizedQuery + " ") ||
      normalizedTitle.startsWith(normalizedQuery + ":") ||
      normalizedTitle.includes(" " + normalizedQuery + " ") ||
      normalizedTitle.endsWith(" " + normalizedQuery) ||
      normalizedTitle.includes(" " + normalizedQuery + ":")
    ) {
      bestRank = Math.min(bestRank, 1);
    } else if (normalizedTitle.includes(normalizedQuery)) {
      bestRank = Math.min(bestRank, 3);
    }
  }
  return bestRank;
}

function isJapanese(item: SearchItem | CinemetaMovie): boolean {
  const tmdbItem = item as SearchItem;
  const cinemetaItem = item as CinemetaMovie;
  const language = typeof tmdbItem.id === "number" ? tmdbItem.original_language : cinemetaItem.language;
  const countries = typeof tmdbItem.id === "number" ? tmdbItem.origin_country : cinemetaItem.country;
  return language?.toLowerCase() === "ja" ||
    Boolean(countries?.some((country) => /^(jp|jpn|japan)$/i.test(country)));
}

function isAnimated(item: SearchItem | CinemetaMovie): boolean {
  const tmdbItem = item as SearchItem;
  const cinemetaItem = item as CinemetaMovie;
  const genres = typeof tmdbItem.id === "number" ? tmdbItem.genre_ids : cinemetaItem.genres;
  return Boolean(genres?.some((genre) =>
    typeof genre === "number" ? genre === 16 : /animation|anime/i.test(genre)
  ));
}

function hasOriginInfo(item: CinemetaMovie): boolean {
  return Boolean(item.language || item.country?.length);
}

function includeCinemetaAnimation(item: CinemetaMovie, category: "anime" | "cartoon"): boolean {
  // The Cinemeta catalogue request itself is genre-filtered. Some preview objects omit
  // country/language, so keep those results rather than returning an empty anime shelf.
  if (item.genres?.length && !item.genres.some((genre) => /animation|anime/i.test(genre))) return false;
  if (category === "anime") return isJapanese(item) || !hasOriginInfo(item);
  return !isJapanese(item);
}

function includeInCategory(item: SearchItem, category: Category): boolean {
  if (category === "movie") return item.media_type === "movie";
  if (category === "series") return item.media_type === "tv";
  if (category === "anime") return isAnimated(item) && isJapanese(item);
  if (category === "cartoon") return isAnimated(item) && !isJapanese(item);
  if (category === "documentary") return Boolean(item.genre_ids?.includes(99));
  return false;
}

function includeCinemetaDocumentary(item: CinemetaMovie): boolean {
  return Boolean(item.genres?.some((genre) => /documentary/i.test(genre)));
}

function deduplicate<T extends { title: string; year: string; mediaType: MediaType }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = normalize(item.title) + "|" + item.year + "|" + item.mediaType;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function fromCinemeta(item: CinemetaMovie, expectedType: CinemetaType) {
  const imdbId = item.imdb_id || item.id;
  const mediaType: MediaType = expectedType === "series" ? "tv" : "movie";
  return {
    id: "cinemeta:" + expectedType + ":" + imdbId,
    source: "catalogue" as const,
    mediaType,
    title: item.name || item.title || "",
    year: item.year ? String(item.year) : item.released?.slice(0, 4) || "",
    overview: item.description || "Details are available. Tap the title to check in-player playback.",
    poster: item.poster || null,
    rating: item.imdbRating
      ? Number.isFinite(Number(item.imdbRating)) ? Number(item.imdbRating) : null
      : null
  };
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  const requested = request.nextUrl.searchParams.get("type") || "movie";
  const category: Category = ["all", "movie", "series", "anime", "cartoon", "documentary", "live-tv", "sports", "music", "games"].includes(requested)
    ? requested as Category
    : "movie";
  const categoryCoverage = getCategoryCoverage().find((entry) => entry.id === category);

  if (["music", "games"].includes(category)) {
    return NextResponse.json({
      results: [],
      category,
      configured: tmdbConfigured(),
      catalogueSources: [],
      categoryCoverage,
      message: categoryCoverage?.summary || "A category-specific provider is not connected yet."
    }, { headers: { "Cache-Control": "no-store" } });
  }

  if (!query) {
    return NextResponse.json({
      results: [],
      category,
      configured: tmdbConfigured(),
      catalogueSources: ["tmdb", "cinemeta", "anilist", "wikimedia-commons"],
      categoryCoverage
    });
  }

  const needsMovies = category === "all" || category === "movie" || category === "anime" || category === "cartoon" || category === "documentary";
  const needsSeries = category === "all" || !["movie", "live-tv", "sports"].includes(category);
  const needsAnime = category === "all" || category === "anime";
  const tmdbPath = category === "all" ? "/search/multi"
    : category === "movie" ? "/search/movie"
    : category === "series" ? "/search/tv" : "/search/multi";
  const playableCategories: Array<Exclude<Category, "all">> = category === "all"
    ? ["movie", "series", "anime", "cartoon", "documentary"]
    : [category];
  const queryVariants = searchAliases(query);
  const primaryQuery = queryVariants[0] || query;
  const secondaryQuery = queryVariants[1];
  const [primaryTmdbGroup, cinemetaMovies, primaryCinemetaSeries, playableSourceGroups, anilistItems] = await Promise.all([
    ["live-tv", "sports"].includes(category)
      ? Promise.resolve(null)
      : tmdbRequest<{ results?: SearchItem[] }>(tmdbPath, {
          query: primaryQuery,
          include_adult: "false",
          language: "en-US",
          region: regionCode(),
          page: "1"
        }),
    needsMovies ? searchCinemeta("movie", primaryQuery, 30, category === "anime" || category === "cartoon" ? "Animation" : undefined) : Promise.resolve([]),
    needsSeries
      ? searchCinemeta("series", primaryQuery, 30, category === "anime" || category === "cartoon" ? "Animation" : undefined)
      : Promise.resolve([]),
    Promise.all(playableCategories.map((playableCategory) => searchPlayableCatalogue(query, playableCategory, category === "all" ? 5 : 8))),
    needsAnime ? searchAniListAnime(query, 20) : Promise.resolve([])
  ]);

  const tmdbGroups = primaryTmdbGroup ? [primaryTmdbGroup] : [];
  const cinemetaSeriesGroups = needsSeries ? [primaryCinemetaSeries] : [];
  const primaryTitles = [
    ...(primaryTmdbGroup?.results || []).map((item) => item.title || item.name || ""),
    ...cinemetaMovies.map((item) => item.name || item.title || ""),
    ...primaryCinemetaSeries.map((item) => item.name || item.title || ""),
    ...anilistItems.map((item) => item.title || "")
  ];
  const hasStrongPrimaryMatch = primaryTitles.some((title) => relevanceRank(title, [primaryQuery]) <= 1);

  if (!hasStrongPrimaryMatch && secondaryQuery && !["live-tv", "sports"].includes(category)) {
    const [aliasTmdbGroup, aliasCinemetaSeries] = await Promise.all([
      tmdbRequest<{ results?: SearchItem[] }>(tmdbPath, {
        query: secondaryQuery,
        include_adult: "false",
        language: "en-US",
        region: regionCode(),
        page: "1"
      }),
      needsSeries
        ? searchCinemeta("series", secondaryQuery, 30, category === "anime" || category === "cartoon" ? "Animation" : undefined)
        : Promise.resolve([])
    ]);
    if (aliasTmdbGroup) tmdbGroups.push(aliasTmdbGroup);
    if (needsSeries) cinemetaSeriesGroups.push(aliasCinemetaSeries);
  }

  const playableSources = playableSourceGroups.flat();
  const tmdbResults = tmdbGroups.flatMap((group) => group?.results || []);
  const cinemetaSeries = cinemetaSeriesGroups.flat();

  const tmdbItems = tmdbResults
    .filter((item) => category === "all"
      ? item.media_type === "movie" || item.media_type === "tv"
      : category === "movie" || category === "series" || includeInCategory(item, category))
    .filter((item) => Boolean(item.title || item.name))
    .map((item) => {
      const mediaType: MediaType = category === "movie" ? "movie"
        : category === "series" ? "tv"
        : item.media_type === "tv" ? "tv" : "movie";
      const title = item.title || item.name || "";
      return {
        id: "tmdb:" + mediaType + ":" + item.id,
        source: "catalogue" as const,
        mediaType,
        title,
        year: (item.release_date || item.first_air_date || "").slice(0, 4),
        overview: item.overview || "Details are available. Tap the title to check in-player playback.",
        poster: posterUrl(item.poster_path),
        rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : null
      };
    });

  const cinemetaItems = [
    ...(needsMovies ? cinemetaMovies.filter((item) => {
      if (category === "all" || category === "movie") return true;
      if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
      if (category === "documentary") return includeCinemetaDocumentary(item);
      return false;
    }).map((item) => fromCinemeta(item, "movie")) : []),
    ...(needsSeries ? cinemetaSeries.filter((item) => {
      if (category === "all" || category === "series") return true;
      if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
      if (category === "documentary") return includeCinemetaDocumentary(item);
      return false;
    }).map((item) => fromCinemeta(item, "series")) : [])
  ];

  const anilistCatalogueItems = anilistItems.map((item) => ({
    id: "anilist:" + item.id,
    source: "catalogue" as const,
    mediaType: item.mediaType,
    title: item.title,
    year: item.year,
    overview: item.overview,
    poster: item.poster,
    rating: item.rating
  }));

  const streamingItems = playableSources.map((item) => ({
    id: item.id,
    source: item.providerId === "vimeo-ott" ? "vimeo" as const
      : item.providerId === "wikimedia-commons" ? "commons" as const : "partner" as const,
    mediaType: item.mediaType === "live" ? "live" as const : item.mediaType === "tv" ? "tv" as const : "movie" as const,
    title: item.title,
    year: item.year,
    overview: item.overview,
    poster: item.poster,
    rating: null,
    directAvailable: item.playbackAvailable
  }));

  const results = deduplicate([...streamingItems, ...tmdbItems, ...cinemetaItems, ...anilistCatalogueItems])
    .sort((a, b) => relevanceRank(a.title, queryVariants) - relevanceRank(b.title, queryVariants))
    .slice(0, category === "all" ? 60 : 30);

  return NextResponse.json({
    results,
    category,
    configured: tmdbConfigured(),
    catalogueSources: [
      ...(tmdbResults.length ? ["tmdb"] : []),
      ...(cinemetaMovies.length ? ["cinemeta-movies"] : []),
      ...(cinemetaSeries.length ? ["cinemeta-series"] : []),
      ...(playableSources.some((item) => item.providerId === "wikimedia-commons") ? ["wikimedia-commons"] : []),
      ...(playableSources.some((item) => item.providerId === "vimeo-ott") ? ["vimeo-ott"] : []),
      ...(playableSources.some((item) => item.providerId === "partner-feed") ? ["authorised-partner-feed"] : []),
      ...(anilistItems.length ? ["anilist"] : [])
    ],
    region: regionCode(),
    categoryCoverage,
    ...((category === "live-tv" || category === "sports") && results.length === 0
      ? { message: "No authorised partner-feed entries matched this search in region " + regionCode() + "." }
      : {})
  }, {
    headers: { "Cache-Control": "public, s-maxage=90, stale-while-revalidate=300" }
  });
}
```

### `app/api/watch/route.ts`

Source blob SHA: `8387f4d14282537d4578ca21b744ac199f145969`

```typescript
import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, searchCinemeta, validImdbId } from "@/lib/cinemeta";
import { buildStreamlyServers } from "@/lib/streamly-servers";

import { getAniListAnime } from "@/lib/anilist";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { searchPlayableCatalogue, resolveProviderPlayback } from "@/lib/streaming/adapters";
import { searchStremioAddonsByExternalIds, stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";
import { getJustWatchOffers } from "@/lib/justwatch-offers";

export const dynamic = "force-dynamic";

type TmdbContent = {
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  id?: number;
  media_type?: "movie" | "tv" | "person";
};
type AvailabilityResponse = { results?: Record<string, ProviderRegion> };
type AuthorizedSourceOption = {
  id: string;
  providerId: string;
  name: string;
  delivery: "file" | "hls" | "dash" | "embed";
};

function normalizeTitle(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function justWatchSearchUrl(title: string, region: string): string {
  const country = /^[A-Z]{2}$/.test(region) ? region.toLowerCase() : "it";
  const url = new URL("https://www.justwatch.com/" + country + "/search");
  url.searchParams.set("q", title);
  return url.toString();
}

function episodeNumber(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 9999 ? parsed : 1;
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  const region = regionCode();
  const preferredAudioLanguage = (request.nextUrl.searchParams.get("audioLanguage") || "it").trim().slice(0, 40);
  const playbackContext = {
    season: episodeNumber(request.nextUrl.searchParams.get("season")),
    episode: episodeNumber(request.nextUrl.searchParams.get("episode")),
    preferredAudioLanguage: preferredAudioLanguage || "it"
  };

  const playback = await resolveProviderPlayback(id, playbackContext);
  if (playback?.delivery === "dash") {
    const film = {
      title: playback.title,
      year: playback.year,
      overview: playback.overview,
      videoUrl: playback.url,
      pageUrl: playback.referenceUrl || playback.url,
      licenseName: playback.licenseName || "Partner entitlement",
      licenseUrl: playback.licenseUrl || "",
      attribution: playback.attribution,
      captions: playback.captions || [],
      humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
    };
    return NextResponse.json({
      kind: "dash",
      film,
      manifestUrl: playback.url,
      drm: playback.drm || null,
      mediaType: playback.mediaType === "tv" ? "tv" : "movie",
      sourceId: id
    }, { headers: { "Cache-Control": "no-store" } });
  }
  if (playback?.delivery === "hls") {
    const film = {
      title: playback.title,
      year: playback.year,
      overview: playback.overview,
      videoUrl: playback.url,
      pageUrl: playback.referenceUrl || playback.url,
      licenseName: playback.licenseName || "Partner entitlement",
      licenseUrl: playback.licenseUrl || "",
      attribution: playback.attribution,
      captions: playback.captions || [],
      humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
    };
    return NextResponse.json({
      kind: "hls",
      film,
      playlistUrl: playback.url,
      mediaType: playback.mediaType === "tv" ? "tv" : "movie",
      sourceId: id
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (playback?.delivery === "file") {
    return NextResponse.json({
      kind: "direct",
      mediaType: playback.mediaType === "tv" ? "tv" : "movie",
      sourceId: id,
      film: {
        title: playback.title,
        year: playback.year,
        overview: playback.overview,
        videoUrl: playback.url,
        pageUrl: playback.referenceUrl || playback.url,
        licenseName: playback.licenseName || "Declared open licence",
        licenseUrl: playback.licenseUrl || "",
        attribution: playback.attribution,
        captions: playback.captions || [],
      humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
      }
    }, { headers: { "Cache-Control": "no-store" } });
  }
  if (playback?.delivery === "embed" && playback.providerId === "vimeo-ott") {
    return NextResponse.json({
      kind: "vimeo",
      film: {
        id: playback.itemId,
        title: playback.title,
        year: playback.year,
        overview: playback.overview,
        poster: playback.poster,
        embedUrl: playback.url,
        source: "vimeo"
      }
    }, { headers: { "Cache-Control": "no-store" } });
  }

  let title = "";
  let mediaType: "movie" | "tv" = "movie";
  let mediaYear = "";
  let availability: AvailabilityResponse | null = null;

  const tmdbMatch = /^tmdb:(movie|tv):(\d+)$/.exec(id) || /^tmdb:(\d+)$/.exec(id);
  const tmdbType = tmdbMatch ? (tmdbMatch[1] === "tv" ? "tv" : "movie") : null;
  const tmdbId = tmdbMatch ? (tmdbMatch[2] || tmdbMatch[1]) : null;
  let streamlyTmdbId: string | null = tmdbId;
  const cinemetaMatch = /^cinemeta:(movie|series):(tt\d{5,12})$/.exec(id) || /^cinemeta:(tt\d{5,12})$/.exec(id);
  const anilistMatch = /^anilist:(\d+)$/.exec(id);
  let sourceCategory: "movie" | "series" | "anime" = "movie";
  const cinemetaType: CinemetaType | null = cinemetaMatch
    ? (cinemetaMatch[1] === "series" ? "series" : "movie")
    : null;
  const imdbId = cinemetaMatch ? (cinemetaMatch[2] || cinemetaMatch[1]) : null;
  const stremioExternalIds = new Set<string>();
  if (imdbId) stremioExternalIds.add(imdbId);
  if (tmdbId) stremioExternalIds.add("tmdb:" + tmdbId);

  if (tmdbId && tmdbType) {
    mediaType = tmdbType;
    sourceCategory = tmdbType === "tv" ? "series" : "movie";
    const endpoint = tmdbType === "tv" ? "/tv/" : "/movie/";
    const [content, providers] = await Promise.all([
      tmdbRequest<TmdbContent>(endpoint + tmdbId, { language: "en-US" }),
      tmdbRequest<AvailabilityResponse>(endpoint + tmdbId + "/watch/providers")
    ]);
    if (!content || !(content.title || content.name)) {
      return NextResponse.json({
        kind: "alternative",
        message: "This title's details could not be loaded from the connected catalogue."
      });
    }
    title = content.title || content.name || "";
    mediaYear = (content.release_date || content.first_air_date || "").slice(0, 4);
    availability = providers;
  } else if (imdbId && cinemetaType && validImdbId(imdbId)) {
    sourceCategory = cinemetaType === "series" ? "series" : "movie";
    const item = await getCinemetaItem(cinemetaType, imdbId);
    if (!item?.name) {
      return NextResponse.json({
        kind: "alternative",
        message: "This title's metadata is temporarily unavailable. Please try the search again."
      });
    }

    title = item.name;
    mediaType = cinemetaType === "series" ? "tv" : "movie";
    mediaYear = item.year ? String(item.year) : item.released?.slice(0, 4) || "";
    if (item.moviedb_id && Number.isInteger(item.moviedb_id)) streamlyTmdbId = String(item.moviedb_id);

    if (item.moviedb_id && tmdbConfigured()) {
      const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
      availability = await tmdbRequest<AvailabilityResponse>(
        endpoint + item.moviedb_id + "/watch/providers"
      );
    }
  } else if (anilistMatch) {
    sourceCategory = "anime";
    const anime = await getAniListAnime(Number(anilistMatch[1]));
    if (!anime) {
      return NextResponse.json({
        kind: "alternative",
        message: "AniList could not load this anime title. Please try the search again."
      }, { status: 404 });
    }
    title = anime.title;
    mediaType = anime.mediaType;
    mediaYear = anime.year;

    if (tmdbConfigured()) {
      const tmdbSearch = await tmdbRequest<{ results?: TmdbContent[] }>("/search/multi", {
        query: title,
        include_adult: "false",
        language: "en-US",
        page: "1"
      });
      const expectedTitle = normalizeTitle(title);
      const tmdbMatch = (tmdbSearch?.results || []).find((candidate) => {
        if (!candidate.id || candidate.media_type !== mediaType) return false;
        const candidateTitle = normalizeTitle(candidate.title || candidate.name || "");
        if (candidateTitle !== expectedTitle) return false;
        const candidateYear = (candidate.release_date || candidate.first_air_date || "").slice(0, 4);
        if (!mediaYear || !candidateYear) return true;
        return Math.abs(Number(mediaYear) - Number(candidateYear)) <= 1;
      });
      if (tmdbMatch?.id) {
        streamlyTmdbId = String(tmdbMatch.id);
        const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
        availability = await tmdbRequest<AvailabilityResponse>(endpoint + tmdbMatch.id + "/watch/providers");
      }
    }

    // Cinemeta often includes a TMDB cross-reference even when ALFAMVIES has no TMDB API key.
    // Use an exact title/year match only; never pass an AniList ID to a TMDB-based embed URL.
    if (!streamlyTmdbId) {
      const cinemetaTypeForAnime: CinemetaType = mediaType === "tv" ? "series" : "movie";
      const cinemetaCandidates = await searchCinemeta(cinemetaTypeForAnime, title, 24);
      const expectedTitle = normalizeTitle(title);
      const mapped = cinemetaCandidates.find((candidate) => {
        if (!candidate.moviedb_id || !Number.isInteger(candidate.moviedb_id)) return false;
        if (normalizeTitle(candidate.name || "") !== expectedTitle) return false;
        if (!mediaYear || !candidate.year) return true;
        return Math.abs(Number(mediaYear) - Number(candidate.year)) <= 1;
      });
      if (mapped?.moviedb_id) streamlyTmdbId = String(mapped.moviedb_id);
    }
  } else {
    return NextResponse.json({ kind: "alternative", message: "The title identifier is not recognized." }, { status: 400 });
  }

  // Catalogue metadata and availability are not a video stream. Ask only registered,
  // authorised playback adapters for an exact title match; never infer a stream from TMDB.
  if (streamlyTmdbId) stremioExternalIds.add("tmdb:" + streamlyTmdbId);
  if (tmdbId && tmdbType && stremioAddonConfigured()) {
    const externalIdsPath = (tmdbType === "tv" ? "/tv/" : "/movie/") + tmdbId + "/external_ids";
    const externalIds = await tmdbRequest<{ imdb_id?: string }>(externalIdsPath);
    if (externalIds?.imdb_id && validImdbId(externalIds.imdb_id)) {
      stremioExternalIds.add(externalIds.imdb_id);
    }
  }

  const [catalogueCandidates, directIdCandidates] = await Promise.all([
    searchPlayableCatalogue(title, sourceCategory, 12),
    sourceCategory === "movie" || sourceCategory === "series"
      ? searchStremioAddonsByExternalIds(
          Array.from(stremioExternalIds),
          sourceCategory,
          { title, year: mediaYear },
          playbackContext
        )
      : Promise.resolve([])
  ]);
  const candidateIds = new Set<string>();
  const sourceCandidates = [...catalogueCandidates, ...directIdCandidates].filter((candidate) => {
    if (candidateIds.has(candidate.id)) return false;
    candidateIds.add(candidate.id);
    return true;
  });
  const expectedTitle = normalizeTitle(title);
  const matchingSources = sourceCandidates.filter((candidate) => {
    const candidateTitle = normalizeTitle(candidate.title);
    const titleMatch = candidateTitle === expectedTitle ||
      candidateTitle.startsWith(expectedTitle + " ") ||
      candidateTitle.endsWith(" " + expectedTitle);
    if (!titleMatch) return false;
    if (!mediaYear || !candidate.year) return true;
    const a = Number(mediaYear);
    const b = Number(candidate.year);
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1;
  });

  const resolvedSources = (await Promise.all(matchingSources.map(async (candidate) => ({
    candidate,
    playback: await resolveProviderPlayback(candidate.id, playbackContext)
  })))).filter((entry): entry is typeof entry & { playback: NonNullable<typeof entry.playback> } =>
    Boolean(entry.playback)
  );

  const sourceNames: Record<string, string> = {
    "wikimedia-commons": "Wikimedia Commons",
    "vimeo-ott": "Vimeo OTT",
    "partner-feed": "Authorised content partner",
    "stremio-addons": "Configured Stremio add-on"
  };
  const sourceOptions: AuthorizedSourceOption[] = resolvedSources.flatMap(({ candidate, playback }) =>
    playback.delivery === "file" || playback.delivery === "hls" || playback.delivery === "dash" || playback.delivery === "embed"
      ? [{
          id: candidate.id,
          providerId: candidate.providerId,
          name: sourceNames[candidate.providerId] || "Authorised provider",
          delivery: playback.delivery
        }]
      : []
  );

  if (sourceOptions.length > 1) {
    return NextResponse.json({
      kind: "source-options",
      title,
      mediaType,
      sources: sourceOptions,
      message: "More than one configured and rights-reviewed ALFAMVIES source matched this title. Choose the source you want to play."
    }, { headers: { "Cache-Control": "no-store" } });
  }

  if (resolvedSources.length === 1) {
    const resolved = resolvedSources[0].playback;
    if (resolved.delivery === "file") {
      return NextResponse.json({
        kind: "direct",
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: resolvedSources[0].candidate.id,
        film: {
          title: resolved.title,
          year: resolved.year,
          overview: resolved.overview,
          videoUrl: resolved.url,
          pageUrl: resolved.referenceUrl || resolved.url,
          licenseName: resolved.licenseName || "Declared open licence",
          licenseUrl: resolved.licenseUrl || "",
          attribution: resolved.attribution,
          captions: resolved.captions || [],
          humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
        }
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved.delivery === "hls") {
      const film = {
        title: resolved.title,
        year: resolved.year,
        overview: resolved.overview,
        videoUrl: resolved.url,
        pageUrl: resolved.referenceUrl || resolved.url,
        licenseName: resolved.licenseName || "Partner entitlement",
        licenseUrl: resolved.licenseUrl || "",
        attribution: resolved.attribution,
        captions: resolved.captions || [],
          humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
      };
      return NextResponse.json({
        kind: "hls",
        film,
        playlistUrl: resolved.url,
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: resolvedSources[0].candidate.id
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }
    if (resolved.delivery === "dash") {
      const film = {
        title: resolved.title,
        year: resolved.year,
        overview: resolved.overview,
        videoUrl: resolved.url,
        pageUrl: resolved.referenceUrl || resolved.url,
        licenseName: resolved.licenseName || "Partner entitlement",
        licenseUrl: resolved.licenseUrl || "",
        attribution: resolved.attribution,
        captions: resolved.captions || [],
        humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
      };
      return NextResponse.json({
        kind: "dash",
        film,
        manifestUrl: resolved.url,
        drm: resolved.drm || null,
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: resolvedSources[0].candidate.id
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved.delivery === "embed" && resolved.providerId === "vimeo-ott") {
      return NextResponse.json({
        kind: "vimeo",
        film: {
          id: resolved.itemId,
          title: resolved.title,
          year: resolved.year,
          overview: resolved.overview,
          poster: resolved.poster,
          embedUrl: resolved.url,
          source: "vimeo"
        }
      }, { headers: { "Cache-Control": "no-store" } });
    }
  }

  const justWatchOffers = await getJustWatchOffers(title, mediaYear, mediaType);

  const regionProviders = availability?.results?.[region];
  const groups = [
    { label: "Free", items: regionProviders?.free || [] },
    { label: "With ads", items: regionProviders?.ads || [] },
    { label: "Subscription", items: regionProviders?.flatrate || [] },
    { label: "Rent", items: regionProviders?.rent || [] },
    { label: "Buy", items: regionProviders?.buy || [] }
  ];
  const providers = groups.flatMap((group) => group.items.map((provider) => ({
    id: provider.provider_id,
    name: provider.provider_name,
    logo: provider.logo_path ? "https://image.tmdb.org/t/p/w92" + provider.logo_path : null,
    type: group.label
  })));

  // Keep the existing Streamly-compatible server list available to the player.
  // JustWatch remains attached as an external-provider fallback in the result.
  if (streamlyTmdbId) {
    const servers = buildStreamlyServers(mediaType, streamlyTmdbId);
    if (servers.length) {
      return NextResponse.json({
        kind: "streamly",
        title,
        mediaType,
        region,
        tmdbId: streamlyTmdbId,
        servers,
        providerPage: regionProviders?.link || (title ? justWatchSearchUrl(title, region) : null),
        providers,
        justWatchOffers,
        message: "Select a server below. These are third-party embeds; a host response does not guarantee that this title is available or playable."
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }
  }

  return NextResponse.json({
    kind: "providers",
    title,
    mediaType,
    region,
    providerPage: regionProviders?.link || (title ? justWatchSearchUrl(title, region) : null),
    providers,
    justWatchOffers,
    message: (providers.length > 0 || justWatchOffers.length > 0)
      ? "No verified in-player stream is connected for this title. Choose an official Italian streaming service below to open its own player."
      : "This title is in the catalogue, but no compatible, verified playback source is currently connected."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
```

### `lib/streamly-servers.ts`

Source blob SHA: `7670ab9ec3aa991a87b702028236a519e8d1f8a3`

```typescript
export type StreamlyMediaType = "movie" | "tv";

export type StreamlyServer = {
  id: number;
  name: string;
  url: string;
  hideServerControls?: boolean;
};

function numericId(value: string | number): string | null {
  const clean = String(value).trim();
  return /^\d{1,12}$/.test(clean) ? clean : null;
}

function safeEpisode(value: string | number, fallback: number): string {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 9999 ? String(parsed) : String(fallback);
}

/**
 * Streamly-compatible third-party embed adapters.
 *
 * The original Streamly project is MIT-licensed. These are external iframe
 * endpoints; ALFAMVIES does not host or proxy their media.
 */
export function buildStreamlyServers(
  mediaType: StreamlyMediaType,
  mediaId: string | number,
  season: string | number = 1,
  episode: string | number = 1
): StreamlyServer[] {
  const id = numericId(mediaId);
  if (!id) return [];

  const kind = mediaType === "tv" ? "tv" : "movie";
  const s = safeEpisode(season, 1);
  const e = safeEpisode(episode, 1);
  const episodePath = kind === "tv" ? `/${s}/${e}` : "";

  return [
    {
      id: 1,
      name: "VidFast Pro",
      hideServerControls: true,
      url: `https://vidfast.pro/${kind}/${id}${episodePath}?server=alpha&hideServerControls=true&autoPlay=true&theme=9165FF`
    },
    {
      id: 2,
      name: "VidKing",
      url: `https://www.vidking.net/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 3,
      name: "StreamFlix",
      url: `https://watch.streamflix.one/${kind}/${id}/watch?server=1${kind === "tv" ? `&season=${s}&episode=${e}` : ""}`
    },
    {
      id: 4,
      name: "VidSrc To",
      url: `https://vidsrc.to/embed/${kind}/${id}${episodePath}`
    },
    {
      id: 5,
      name: "VidLink Pro",
      url: `https://vidlink.pro/${kind}/${id}${episodePath}`
    },
    {
      id: 6,
      name: "Smashy Stream",
      url: `https://player.smashy.stream/${kind}/${id}${kind === "tv" ? `?s=${s}&e=${e}` : ""}`
    },
    {
      id: 7,
      name: "VidCore",
      url: kind === "tv"
        ? `https://vidcore.org/embed/tv/${id}/${s}/${e}?theme=9165FF`
        : `https://vidcore.org/embed/movie/${id}?theme=9165FF`
    },
    {
      id: 8,
      name: "XPass",
      url: kind === "tv"
        ? `https://play.xpass.top/e/tv/${id}/${s}/${e}`
        : `https://play.xpass.top/e/movie/${id}`
    },
    {
      id: 9,
      name: "VidRock",
      url: kind === "tv"
        ? `https://vidrock.net/tv/${id}/${s}/${e}`
        : `https://vidrock.net/movie/${id}`
    },
    {
      id: 10,
      name: "VidNest",
      url: kind === "tv"
        ? `https://vidnest.fun/tv/${id}/${s}/${e}`
        : `https://vidnest.fun/movie/${id}`
    },
    {
      id: 11,
      name: "PrimeSrc",
      url: kind === "tv"
        ? `https://primesrc.me/embed/tv?tmdb=${id}&season=${s}&episode=${e}`
        : `https://primesrc.me/embed/movie?tmdb=${id}`
    }
  ];
}
```

