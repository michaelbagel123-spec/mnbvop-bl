"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type Hls from "hls.js";
import { buildStreamlyServers, type StreamlyServer } from "@/lib/streamly-servers";
import { DeferredGenreBrowser } from "@/app/components/deferred-genre-browser";
import { PWAInstallButton } from "@/app/components/pwa-install";

type MediaType = "movie" | "tv" | "live";
type Category = "all" | "movie" | "series" | "anime" | "cartoon" | "documentary" | "live-tv" | "sports" | "music" | "games";

type CatalogueItem = {
  id: string;
  source?: "catalogue" | "vimeo" | "commons" | "partner";
  mediaType: MediaType;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  backdrop?: string | null;
  rating: number | null;
  directAvailable?: boolean;
  progressPercent?: number;
};

type Shelf = {
  id: string;
  title: string;
  eyebrow: string;
  description?: string;
  items: CatalogueItem[];
};

type DiscoveryResponse = {
  region: string;
  configured: boolean;
  featured: CatalogueItem | null;
  shelves: Shelf[];
  featuredItems?: CatalogueItem[];
};

type CaptionTrack = { language: string; label: string; format: "vtt"; url: string };
type HumanDubOption = { language: string; label: string; renditionName: string };
type MyDubListConfidence = "very-high" | "high" | "normal" | "low" | "partial" | "not-listed";
type MyDubListLanguageStatus = {
  code: string;
  language: string;
  confidence: MyDubListConfidence;
  listed: boolean;
};
type MyDubListAvailability = {
  source: "MyDubList";
  sourceUrl: string;
  datasetUrl: string;
  attribution: string;
  anilistId: number;
  malIds: number[];
  languages: MyDubListLanguageStatus[];
  note: string;
};

type OpenFilm = {
  title: string;
  year?: string;
  overview: string;
  videoUrl: string;
  pageUrl: string;
  licenseName: string;
  licenseUrl: string;
  attribution?: string;
  captions?: CaptionTrack[];
  humanDubs?: HumanDubOption[];
  audioLanguages?: string[];
};

type Provider = { id: number; name: string; logo: string | null; type: string };
type AudioTrackOption = { id: number; name: string; rawName?: string; language?: string; source: "hls" | "native" | "dash" };
type SubtitleTrackOption = { id: string; name: string; language?: string; source: "hls" | "native"; trackId: number };
type WatchProgress = { item: CatalogueItem; position: number; duration: number; updatedAt: number };
type WatchHistoryEntry = { item: CatalogueItem; openedAt: number };
const WATCH_HISTORY_STORAGE_KEY = "alfamvies:watch-history:v1";
type AuthorizedSourceOption = {
  id: string;
  providerId: string;
  name: string;
  delivery?: "file" | "hls" | "dash";
};
type NativeAudioTrack = { label?: string; language?: string; enabled: boolean };
type NativeAudioTrackList = {
  length: number;
  [index: number]: NativeAudioTrack;
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
};
type VideoWithNativeAudioTracks = HTMLVideoElement & { audioTracks?: NativeAudioTrackList };
type DashTrack = { id?: number; language: string; label?: string | null; active?: boolean };
type DashPlayerHandle = {
  getAudioTracks(): DashTrack[];
  selectAudioTrack(track: DashTrack): void;
  destroy(): Promise<void>;
};

function audioTrackLabel(label: string | undefined, language: string | undefined, index: number): string {
  const cleanLabel = label?.trim();
  if (cleanLabel && !/^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})?$/i.test(cleanLabel)) return cleanLabel;

  const code = language?.trim() || cleanLabel;
  if (!code) return `Track ${index + 1}`;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code.replace(/_/g, "-")) || code;
  } catch {
    return code;
  }
}

const AUDIO_LANGUAGE_PRIMARY: Record<string, string> = {
  it: "it", ita: "it", italian: "it", italiano: "it",
  en: "en", eng: "en", english: "en",
  de: "de", deu: "de", ger: "de", german: "de", deutsch: "de",
  fr: "fr", fra: "fr", fre: "fr", french: "fr", francais: "fr", français: "fr",
  es: "es", spa: "es", spanish: "es", espanol: "es", español: "es",
  ru: "ru", rus: "ru", russian: "ru"
};

function languagePrimary(value: string): string {
  const clean = value.trim().toLocaleLowerCase().replace(/_/g, "-");
  const base = clean.split("-")[0];
  return AUDIO_LANGUAGE_PRIMARY[clean] || AUDIO_LANGUAGE_PRIMARY[base] || base;
}

function matchesPreferredLanguage(values: Array<string | undefined>, preferred: string): boolean {
  const wanted = languagePrimary(preferred);
  if (!wanted) return false;
  return values.some((value) => Boolean(value && languagePrimary(value) === wanted));
}

function audioLanguageQuery(): string {
  return "&audioLanguage=it";
}

type DubLanguageOption = { code: string; label: string; flag: string; aliases: string[] };

const DUB_LANGUAGE_OPTIONS: DubLanguageOption[] = [
  { code: "it", label: "Italian", flag: "🇮🇹", aliases: ["ita", "italian", "italiano"] }
];

function matchesDubLanguage(track: AudioTrackOption, option: DubLanguageOption): boolean {
  const accepted = [option.code, ...option.aliases].map((value) => value.toLocaleLowerCase());
  return [track.language, track.name].some((value) => {
    const raw = value?.trim().toLocaleLowerCase().replace(/_/g, "-");
    if (!raw) return false;
    const primaryCode = raw.split("-")[0];
    if (accepted.includes(raw) || accepted.includes(primaryCode)) return true;
    const normalized = normalizeSearchTerm(raw);
    return accepted.some((alias) => alias.length > 3 && normalized.startsWith(normalizeSearchTerm(alias)));
  });
}

function matchesHumanDubRendition(track: AudioTrackOption, dub: HumanDubOption): boolean {
  const actualName = normalizeSearchTerm(track.rawName || track.name);
  const expectedName = normalizeSearchTerm(dub.renditionName);
  const languageMatches = !track.language || matchesPreferredLanguage([track.language], dub.language);
  return Boolean(actualName && expectedName && actualName === expectedName && languageMatches);
}

type JustWatchOffer = {
  provider: string;
  url: string;
  availability: "Free" | "With ads" | "Subscription" | "Rent" | "Buy";
};

type WatchResult =
  | { kind: "direct"; film: OpenFilm; mediaType?: "movie" | "tv"; sourceId?: string; fallbackSourceIds?: string[] }
  | { kind: "hls"; film: OpenFilm; playlistUrl: string; mediaType?: "movie" | "tv"; sourceId?: string; fallbackSourceIds?: string[] }
  | { kind: "dash"; film: OpenFilm; manifestUrl: string; drm?: { system: "widevine"; licenseUrl: string } | null; mediaType?: "movie" | "tv"; sourceId?: string; fallbackSourceIds?: string[] }
  | { kind: "streamly"; title: string; mediaType: "movie" | "tv"; region: string; tmdbId: string; providerPage: string | null; providers: Provider[]; justWatchOffers?: JustWatchOffer[]; message: string }
  | { kind: "providers"; title: string; mediaType?: MediaType; region: string; providerPage: string | null; providers: Provider[]; justWatchOffers?: JustWatchOffer[]; message: string }
  | { kind: "alternative"; message?: string };

function JustWatchOffersPanel({ offers, floating = false }: { offers: JustWatchOffer[]; floating?: boolean }) {
  const adFreeOffers = offers.filter((offer) => offer.availability !== "With ads");
  if (adFreeOffers.length === 0) return null;

  return (
    <section className={"watch-justwatch-offers" + (floating ? " is-floating" : "")} aria-label="Official streaming services in Italy">
      <div className="watch-justwatch-heading">
        <strong>Official streaming services in Italy</strong>
        <span>JustWatch · movies and TV</span>
      </div>
      <div className="watch-justwatch-list">
        {adFreeOffers.map((offer) => (
          <a
            className="watch-justwatch-link"
            href={offer.url}
            key={offer.provider + offer.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>{offer.provider}</span>
            <small>{offer.availability}</small>
          </a>
        ))}
      </div>
      <p className="watch-justwatch-note">This opens the service's own player. ALFAMVIES does not host or retransmit videos; check Italian-audio availability on that service.</p>
    </section>
  );
}

const categoryLabels: Array<{ id: Category; label: string; shelf: string }> = [
  { id: "all", label: "All", shelf: "all" },
  { id: "movie", label: "Movies", shelf: "movies" },
  { id: "series", label: "TV Shows", shelf: "series" },
  { id: "anime", label: "Anime", shelf: "anime" },
  { id: "cartoon", label: "Cartoons", shelf: "cartoons" },
  { id: "documentary", label: "Documentaries", shelf: "documentaries" },
  { id: "live-tv", label: "Live TV", shelf: "live-tv" },
  { id: "sports", label: "Sports", shelf: "sports" },
  { id: "music", label: "Music", shelf: "music" },
  { id: "games", label: "Games", shelf: "games" }
];

function categoryLabel(category: Category) {
  return categoryLabels.find((item) => item.id === category)?.label || "Movies";
}

function normalizeSearchTerm(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

type SearchCacheEntry = {
  items: CatalogueItem[];
  message: string;
  cachedAt: number;
};

function TitleCard({
  item,
  rank,
  openTitle,
  saved,
  onToggleSave
}: {
  item: CatalogueItem;
  rank?: number;
  openTitle: (item: CatalogueItem) => void;
  saved: boolean;
  onToggleSave: () => void;
}) {
  return (
    <div className="cl-search-card">
      <button className={rank ? "title-card ranked-card" : "title-card"} type="button" data-watch-id={item.id} data-watch-title={item.title} data-watch-type={item.mediaType} data-watch-year={item.year} onClick={() => void openTitle(item)}>
        <span className="poster-wrap">
          {item.poster
            ? <img className="poster-image" src={item.poster} alt="" width={342} height={513} loading="lazy" decoding="async" />
            : <span className="poster-placeholder"><span>✦</span><small>ALFAMVIES</small></span>}
          <span className="poster-shade" />
          <span className="poster-play"><span>↗</span></span>
          {item.directAvailable && <span className="card-source-tag">IN PLAYER</span>}
          {rank && <span className="rank-number">{rank}</span>}
        </span>
        <span className="title-card-copy">
          <span className="title-row">
            <strong>{item.title}</strong>
            {item.rating !== null && <span className="rating">★ {item.rating.toFixed(1)}</span>}
          </span>
          <span className="title-meta">{item.year || "Movie"} <i>•</i> {item.mediaType === "live" ? "Live" : item.mediaType === "tv" ? "TV Shows" : "Movie"}</span>
        </span>
      </button>
      <button
        type="button"
        className={"cl-search-save" + (saved ? " is-saved" : "")}
        onClick={onToggleSave}
        aria-label={saved ? "Remove " + item.title + " from your library" : "Add " + item.title + " to your library"}
        title={saved ? "Remove from library" : "Add to library"}
      >
        {saved ? "✓" : "+"}
      </button>
    </div>
  );
}

function BrowseShelf({
  shelf,
  number,
  openTitle,
  onClear
}: {
  shelf: Shelf;
  number: number;
  openTitle: (item: CatalogueItem) => void;
  onClear?: () => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const isTopTen = shelf.id === "top10";
  const isWide = shelf.id === "current-tv";

  // A shelf is a horizontal scroller: native lazy-loading alone can still fetch
  // every poster because all of them share the same vertical position. Load only
  // images close to the visible part of this row.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const pending = Array.from(track.querySelectorAll<HTMLImageElement>("img[data-src]"));
    if (pending.length === 0) return;

    const loadImage = (image: HTMLImageElement, priority: "auto" | "low" = "low") => {
      const source = image.dataset.src;
      if (!source) return;
      image.loading = "eager";
      image.fetchPriority = priority;
      image.src = source;
      delete image.dataset.src;
    };

    if (!("IntersectionObserver" in window)) {
      pending.forEach((image) => loadImage(image, "auto"));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const image = entry.target as HTMLImageElement;
        // Give on-screen artwork normal browser priority; keep nearby preloads
        // low-priority so they never compete with the images the viewer sees.
        loadImage(image, entry.intersectionRatio > 0 ? "auto" : "low");
        observer.unobserve(image);
      }
    }, { rootMargin: "320px 320px" });

    pending.forEach((image) => observer.observe(image));
    return () => observer.disconnect();
  }, [shelf.items]);

  function scrollTrack(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({ left: direction * Math.max(360, track.clientWidth * 0.78), behavior: "smooth" });
  }

  return (
    <section className={"cl-section" + (isTopTen ? " cl-section-topten" : "")} id={shelf.id}>
      <div className="cl-section-heading cl-gutter">
        <div className="cl-section-heading-copy">
          <div className="cl-eyebrow cl-section-number">No. {String(number).padStart(2, "0")}</div>
          <h2>{shelf.title}</h2>
          <p>{shelf.description || shelf.eyebrow}</p>
        </div>
        <div className="cl-section-heading-actions">
          {onClear && <button className="cl-history-clear" type="button" onClick={onClear} aria-label="Clear watch history">Clear history</button>}
          <div className="cl-slider-controls">
          <button type="button" onClick={() => scrollTrack(-1)} aria-label={"Scroll " + shelf.title + " left"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
          </button>
          <button type="button" onClick={() => scrollTrack(1)} aria-label={"Scroll " + shelf.title + " right"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7" /></svg>
          </button>
          </div>
        </div>
      </div>
      <div ref={trackRef} className={"cl-slider-track cl-gutter" + (isTopTen ? " cl-slider-topten" : isWide ? " cl-slider-wide" : "")}>
        {shelf.items.map((item, index) => (
          <button type="button" key={item.id} data-watch-id={item.id} data-watch-title={item.title} data-watch-type={item.mediaType} data-watch-year={item.year} className={isTopTen ? "cl-topten-card" : isWide ? "cl-wide-card" : "cl-poster-card"} onClick={() => void openTitle(item)} aria-label={"Open " + item.title}>
            {isTopTen ? (
              <>
                <span className="cl-topten-artline">
                  <span className="cl-topten-rank" aria-hidden="true">{index + 1}</span>
                  <span className="cl-topten-poster">
                    {item.poster ? <img data-src={item.poster} alt="" width={342} height={513} decoding="async" draggable="false" /> : <span className="cl-art-fallback">ALFA</span>}
                    <span className="cl-card-play" aria-hidden="true">▶</span>
                  </span>
                </span>
                <span className="cl-topten-copy"><strong>{item.title}</strong><small>{item.year || "Movie"}</small></span>
              </>
            ) : isWide ? (
              <>
                <span className="cl-wide-art">
                  {item.backdrop || item.poster ? <img data-src={item.backdrop || item.poster || ""} alt="" width={640} height={360} decoding="async" draggable="false" /> : <span className="cl-art-fallback">ALFAMVIES</span>}
                  <span className="cl-card-play" aria-hidden="true">▶</span>
                </span>
                <span className="cl-wide-copy">
                  <strong>{item.title}</strong>
                  <span>{item.rating !== null ? "★ " + item.rating.toFixed(1) + "  ·  " : ""}{item.year || "Movie"} / TV Shows</span>
                </span>
              </>
            ) : (
              <>
                <span className="cl-poster-art">
                  {item.poster ? <img data-src={item.poster} alt="" width={342} height={513} decoding="async" draggable="false" /> : <span className="cl-art-fallback">ALFAMVIES</span>}
                  <span className="cl-card-play" aria-hidden="true">▶</span>
                  {typeof item.progressPercent === "number" && (
                    <span className="cl-watch-progress" role="progressbar" aria-label={item.progressPercent + "% watched"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progressPercent}>
                      <i style={{ width: item.progressPercent + "%" }} />
                    </span>
                  )}
                  {item.directAvailable && <span className="cl-source-pill">IN PLAYER</span>}
                </span>
                <span className="cl-poster-copy">
                  <strong>{item.title}</strong>
                  <small>{item.year || "Movie"} <i>·</i> {item.mediaType === "tv" ? "TV Shows" : "Movie"}</small>
                </span>
              </>
            )}
          </button>
        ))}
      </div>
    </section>
  );
}


export default function Home() {
  const [discovery, setDiscovery] = useState<DiscoveryResponse | null>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryError, setDiscoveryError] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [query, setQuery] = useState("");
  const [searchItems, setSearchItems] = useState<CatalogueItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchMessage, setSearchMessage] = useState("");
  const [searched, setSearched] = useState(false);
  const [watching, setWatching] = useState<CatalogueItem | null>(null);
  const [watchResult, setWatchResult] = useState<WatchResult | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [playerMuted, setPlayerMuted] = useState(true);
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState(-1);
  const [italianAudioReady, setItalianAudioReady] = useState(false);
  const [dubMenuOpen, setDubMenuOpen] = useState(false);
  const [dubAvailability, setDubAvailability] = useState<MyDubListAvailability | null>(null);
  const [dubAvailabilityLoading, setDubAvailabilityLoading] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrackOption[]>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState("off");
  const [featuredIndex, setFilmdIndex] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [myList, setMyList] = useState<CatalogueItem[]>([]);
  const [myListReady, setMyListReady] = useState(false);
  const [continueWatching, setContinueWatching] = useState<WatchProgress[]>([]);
  const [progressReady, setProgressReady] = useState(false);
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>([]);
  const [watchHistoryReady, setWatchHistoryReady] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const [authorizedSources, setAuthorizedSources] = useState<AuthorizedSourceOption[]>([]);
  const authorizedSourcesRef = useRef<AuthorizedSourceOption[]>([]);
  const [activeAuthorizedSourceId, setActiveAuthorizedSourceId] = useState("");
  const attemptedAuthorizedSourcesRef = useRef(new Set<string>());
  const [episodeSeason, setEpisodeSeason] = useState(1);
  const [episodeNumberValue, setEpisodeNumberValue] = useState(1);
  const [episodeSeasonDraft, setEpisodeSeasonDraft] = useState("1");
  const [episodeNumberDraft, setEpisodeNumberDraft] = useState("1");
  const [episodePickerOpen, setEpisodePickerOpen] = useState(false);
  const [seasonOptions, setSeasonOptions] = useState<Array<{ seasonNumber: number; episodeCount: number }>>([]);
  const [seasonOptionsLoading, setSeasonOptionsLoading] = useState(false);
  const [streamlyServerId, setStreamlyServerId] = useState(10);
  const [streamlySeason, setStreamlySeason] = useState(1);
  const [streamlyEpisode, setStreamlyEpisode] = useState(1);
  const [streamlySeasonDraft, setStreamlySeasonDraft] = useState("1");
  const [streamlyEpisodeDraft, setStreamlyEpisodeDraft] = useState("1");
  const [streamlyIframeError, setStreamlyIframeError] = useState(false);
  const streamlyAttemptedServersRef = useRef(new Set<number>([1]));

  const searchRef = useRef<HTMLInputElement>(null);
  const searchCacheRef = useRef(new Map<string, SearchCacheEntry>());
  const watchResultCacheRef = useRef(new Map<string, { result: WatchResult; cachedAt: number }>());
  const watchPrefetchInFlightRef = useRef(new Map<string, Promise<void>>());
  const playerShellRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashRef = useRef<DashPlayerHandle | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const lastProgressWriteRef = useRef(0);
  const resumeAppliedRef = useRef("");

  useEffect(() => {
    if (!watching || watching.mediaType !== "tv") {
      setSeasonOptions([]);
      setSeasonOptionsLoading(false);
      return;
    }
    const controller = new AbortController();
    setSeasonOptions([]);
    setSeasonOptionsLoading(true);
    fetch("/api/tv-seasons?id=" + encodeURIComponent(watching.id) + "&type=tv", {
      cache: "no-store",
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Season metadata unavailable");
        const data = await response.json() as { seasons?: Array<{ seasonNumber: number; episodeCount: number }> };
        const seasons = (data.seasons || []).filter((season) =>
          Number.isInteger(season.seasonNumber) && season.seasonNumber > 0 &&
          Number.isInteger(season.episodeCount) && season.episodeCount > 0
        );
        if (!controller.signal.aborted) {
          setSeasonOptions(seasons);
          const firstSeason = seasons[0];
          if (firstSeason) {
            setEpisodeSeason(firstSeason.seasonNumber);
            setEpisodeSeasonDraft(String(firstSeason.seasonNumber));
            setEpisodeNumberValue(1);
            setEpisodeNumberDraft("1");
            setStreamlySeason(firstSeason.seasonNumber);
            setStreamlySeasonDraft(String(firstSeason.seasonNumber));
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setSeasonOptions([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setSeasonOptionsLoading(false);
      });
    return () => controller.abort();
  }, [watching?.id, watching?.mediaType]);

  const prefetchTitle = useCallback((item: CatalogueItem) => {
    const cacheKey = item.id + "|1|1|it";
    const cached = watchResultCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 5 * 60_000) return;
    if (watchPrefetchInFlightRef.current.has(cacheKey)) return;

    const episodeQuery = item.mediaType === "tv" ? "&season=1&episode=1" : "";
    const request = fetch("/api/watch?id=" + encodeURIComponent(item.id) + episodeQuery + "&title=" + encodeURIComponent(item.title) + "&year=" + encodeURIComponent(item.year || "") + audioLanguageQuery(), {
      cache: "no-store"
    })
      .then(async (response) => {
        if (!response.ok) return;
        const result = await response.json() as WatchResult;
        if (result.kind !== "alternative") {
          watchResultCacheRef.current.set(cacheKey, { result, cachedAt: Date.now() });
        }
      })
      .catch(() => undefined)
      .finally(() => watchPrefetchInFlightRef.current.delete(cacheKey));

    watchPrefetchInFlightRef.current.set(cacheKey, request);
  }, []);

  useEffect(() => {
    const prefetchFromCard = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const card = target.closest<HTMLElement>("[data-watch-id]");
      if (!card) return;
      const id = card.dataset.watchId;
      const title = card.dataset.watchTitle;
      const mediaType = card.dataset.watchType;
      if (!id || !title || (mediaType !== "movie" && mediaType !== "tv" && mediaType !== "live")) return;
      prefetchTitle({
        id,
        title,
        mediaType,
        year: card.dataset.watchYear || "",
        overview: "",
        poster: null,
        rating: null
      });
    };

    document.addEventListener("pointerover", prefetchFromCard, { passive: true });
    document.addEventListener("pointerdown", prefetchFromCard, { passive: true });
    document.addEventListener("focusin", prefetchFromCard);
    return () => {
      document.removeEventListener("pointerover", prefetchFromCard);
      document.removeEventListener("pointerdown", prefetchFromCard);
      document.removeEventListener("focusin", prefetchFromCard);
    };
  }, [prefetchTitle]);

  const streamlyMediaType = watchResult?.kind === "streamly" ? watchResult.mediaType : null;
  const streamlyTmdbId = watchResult?.kind === "streamly" ? watchResult.tmdbId : null;
  const streamlyServers = useMemo(
    () => streamlyMediaType && streamlyTmdbId
      ? buildStreamlyServers(streamlyMediaType, streamlyTmdbId, streamlySeason, streamlyEpisode)
      : [],
    [streamlyMediaType, streamlyTmdbId, streamlySeason, streamlyEpisode]
  );
  const activeStreamlyServer = streamlyServers.find((server) => server.id === streamlyServerId) || streamlyServers[0] || null;

  const handleStreamlyFrameError = useCallback(() => {
    const nextServer = streamlyServers.find((server) => !streamlyAttemptedServersRef.current.has(server.id));
    if (nextServer) {
      streamlyAttemptedServersRef.current.add(nextServer.id);
      setStreamlyServerId(nextServer.id);
      setStreamlyIframeError(false);
      return;
    }
    setStreamlyIframeError(true);
  }, [streamlyServers]);

  // Cross-origin iframe onLoad only confirms that the player page rendered;
  // it does not mean a video stream started. Advance when a player stays
  // stuck for 20 seconds, even if the iframe itself reported a successful load.
  useEffect(() => {
    if (watchResult?.kind !== "streamly" || !activeStreamlyServer || streamlyIframeError) return;
    const timeout = window.setTimeout(handleStreamlyFrameError, 20_000);
    return () => window.clearTimeout(timeout);
  }, [watchResult?.kind, activeStreamlyServer?.url, streamlyIframeError, handleStreamlyFrameError]);

  useEffect(() => {
    if (!playerError) return;
    if (watchResult?.kind !== "direct" && watchResult?.kind !== "hls" && watchResult?.kind !== "dash") return;

    const nextSource = authorizedSourcesRef.current.find((candidate) =>
      !attemptedAuthorizedSourcesRef.current.has(candidate.id)
    );
    if (nextSource) {
      void selectAuthorizedSource(nextSource, true);
    }
  }, [playerError, watchResult, authorizedSources]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("alfamvies:my-list");
      const parsed = stored ? JSON.parse(stored) as unknown : [];
      if (Array.isArray(parsed)) {
        setMyList(parsed.filter((item): item is CatalogueItem =>
          Boolean(item && typeof item === "object" &&
            typeof item.id === "string" &&
            typeof item.title === "string" &&
            (item.mediaType === "movie" || item.mediaType === "tv" || item.mediaType === "live"))
        ));
      }
    } catch {
      setMyList([]);
    } finally {
      setMyListReady(true);
    }
  }, []);

  useEffect(() => {
    if (!myListReady) return;
    try {
      window.localStorage.setItem("alfamvies:my-list", JSON.stringify(myList));
    } catch {
      // The list remains usable for the current session when storage is unavailable.
    }
  }, [myList, myListReady]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("alfamvies:continue-watching");
      const parsed = stored ? JSON.parse(stored) as unknown : [];
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((value): value is WatchProgress => {
          if (!value || typeof value !== "object") return false;
          const entry = value as Partial<WatchProgress>;
          const item = entry.item as Partial<CatalogueItem> | undefined;
          return Boolean(item && typeof item.id === "string" && typeof item.title === "string" &&
            (item.mediaType === "movie" || item.mediaType === "tv" || item.mediaType === "live") &&
            typeof entry.position === "number" && Number.isFinite(entry.position) && entry.position > 0 &&
            typeof entry.duration === "number" && Number.isFinite(entry.duration) && entry.duration > 0 &&
            typeof entry.updatedAt === "number" && Number.isFinite(entry.updatedAt));
        });
        setContinueWatching(valid.slice(0, 20));
      }
    } catch {
      setContinueWatching([]);
    } finally {
      setProgressReady(true);
    }
  }, []);

  useEffect(() => {
    if (!progressReady) return;
    try {
      window.localStorage.setItem("alfamvies:continue-watching", JSON.stringify(continueWatching.slice(0, 20)));
    } catch {
      // Playback remains usable when browser storage is unavailable or full.
    }
  }, [continueWatching, progressReady]);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(WATCH_HISTORY_STORAGE_KEY);
      const parsed = stored ? JSON.parse(stored) as unknown : [];
      if (Array.isArray(parsed)) {
        const valid = parsed.filter((value): value is WatchHistoryEntry => {
          if (!value || typeof value !== "object") return false;
          const entry = value as Partial<WatchHistoryEntry>;
          const item = entry.item as Partial<CatalogueItem> | undefined;
          return Boolean(item && typeof item.id === "string" && typeof item.title === "string" &&
            (item.mediaType === "movie" || item.mediaType === "tv" || item.mediaType === "live") &&
            typeof entry.openedAt === "number" && Number.isFinite(entry.openedAt));
        });
        setWatchHistory(valid.sort((a, b) => b.openedAt - a.openedAt).slice(0, 50));
      }
    } catch {
      setWatchHistory([]);
    } finally {
      setWatchHistoryReady(true);
    }
  }, []);

  useEffect(() => {
    if (!watchHistoryReady) return;
    try {
      window.localStorage.setItem(WATCH_HISTORY_STORAGE_KEY, JSON.stringify(watchHistory.slice(0, 50)));
    } catch {
      // History remains available for the current session when browser storage is unavailable.
    }
  }, [watchHistory, watchHistoryReady]);

  useEffect(() => {
    if (!pendingNavigation || searched || discoveryLoading) return;
    const target = document.getElementById(pendingNavigation);
    const destination = target || document.getElementById("discover");
    if (destination) {
      const fragment = target ? pendingNavigation : "discover";
      window.history.replaceState(null, "", "#" + fragment);
      destination.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    setPendingNavigation(null);
  }, [pendingNavigation, searched, discoveryLoading]);

  useEffect(() => {
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setSearchOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);



  useEffect(() => {
    if (!discovery?.featuredItems || discovery.featuredItems.length < 2 || watching || searched) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState !== "visible" ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      setFilmdIndex((current) => (current + 1) % discovery.featuredItems!.length);
    }, 7500);
    return () => window.clearInterval(interval);
  }, [discovery?.featuredItems, watching, searched]);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/discover", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Catalogue discovery could not be loaded.");
        return await response.json() as DiscoveryResponse;
      })
      .then((data) => {
        setDiscovery(data);
        setFilmdIndex(0);
        setDiscoveryError("");
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setDiscoveryError("The catalogue is temporarily unavailable. Check the TMDB API configuration and try again.");
      })
      .finally(() => setDiscoveryLoading(false));
    return () => controller.abort();
  }, []);

  const savePlaybackProgress = useCallback((force = false) => {
    const item = watching;
    const player = videoRef.current;
    if (!item || !player || !Number.isFinite(player.duration) || player.duration <= 0 ||
        !Number.isFinite(player.currentTime)) return;
    const position = Math.max(0, player.currentTime);
    const duration = player.duration;
    if (!force && position - lastProgressWriteRef.current < 8) return;
    lastProgressWriteRef.current = position;
    if (position < 5) return;
    if (duration - position <= 15) {
      setContinueWatching((current) => current.filter((entry) => entry.item.id !== item.id));
      return;
    }
    const record: WatchProgress = { item, position, duration, updatedAt: Date.now() };
    setContinueWatching((current) => [record, ...current.filter((entry) => entry.item.id !== item.id)]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 20));
  }, [watching]);

  const resumePlayback = useCallback(() => {
    const player = videoRef.current;
    if (!progressReady || !watching || !player || !Number.isFinite(player.duration) ||
        player.duration <= 0 || resumeAppliedRef.current === watching.id) return;
    resumeAppliedRef.current = watching.id;
    const saved = continueWatching.find((entry) => entry.item.id === watching.id);
    if (!saved || saved.position < 10 || saved.duration - saved.position <= 15) return;
    player.currentTime = Math.min(saved.position, Math.max(0, player.duration - 5));
  }, [continueWatching, progressReady, watching]);

  const closeWatch = useCallback(() => {
    savePlaybackProgress(true);
    requestRef.current?.abort();
    requestRef.current = null;
    setWatching(null);
    setDubMenuOpen(false);
    setDubAvailability(null);
    setDubAvailabilityLoading(false);
    setWatchResult(null);
    setWatchLoading(false);
    setPlayerError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setItalianAudioReady(false);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    setStreamlyIframeError(false);
  }, [savePlaybackProgress]);

  function toggleMyList(item: CatalogueItem) {
    setMyList((current) => current.some((saved) => saved.id === item.id)
      ? current.filter((saved) => saved.id !== item.id)
      : [item, ...current]);
  }

  function recordWatchHistory(item: CatalogueItem) {
    setWatchHistory((current) => [
      { item, openedAt: Date.now() },
      ...current.filter((entry) => entry.item.id !== item.id)
    ].slice(0, 50));
  }

  function clearWatchHistory() {
    setWatchHistory([]);
    setContinueWatching([]);
  }

  function navigateToSection(targetId: string) {
    setMobileNavOpen(false);
    setSearchOpen(false);
    if (searched) {
      setPendingNavigation(targetId);
      setSearched(false);
      setSearchItems([]);
      setSearchError("");
      setSearchMessage("");
      setQuery("");
      return;
    }

    const target = document.getElementById(targetId);
    if (target) {
      window.history.replaceState(null, "", "#" + targetId);
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (discoveryLoading) {
      setPendingNavigation(targetId);
      return;
    }
    window.history.replaceState(null, "", "#discover");
    document.getElementById("discover")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function searchTitles(term: string, selectedCategory = category) {
    const value = term.trim();
    if (!value) {
      searchRef.current?.focus();
      return;
    }
    closeWatch();
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setQuery(value);
    setCategory(selectedCategory);
    setSearchOpen(false);
    setSearched(true);
    setSearchError("");
    const cacheKey = selectedCategory + "|" + normalizeSearchTerm(value);
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 90_000) {
      setSearchItems(cached.items);
      setSearchMessage(cached.message);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    setSearchMessage("");

    try {
      const response = await fetch(
        "/api/search?q=" + encodeURIComponent(value) + "&type=" + selectedCategory,
        { signal: controller.signal }
      );
      if (!response.ok) throw new Error("Search failed.");
      const data = await response.json() as { results?: CatalogueItem[]; message?: string };
      if (!controller.signal.aborted) {
        const items = Array.isArray(data.results) ? data.results : [];
        const message = data.message || "";
        setSearchItems(items);
        setSearchMessage(message);
        searchCacheRef.current.set(cacheKey, { items, message, cachedAt: Date.now() });
        while (searchCacheRef.current.size > 30) {
          const oldestKey = searchCacheRef.current.keys().next().value;
          if (!oldestKey) break;
          searchCacheRef.current.delete(oldestKey);
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setSearchItems([]);
      setSearchError("Search is temporarily unavailable. Please try again.");
    } finally {
      if (!controller.signal.aborted) setSearchLoading(false);
    }
  }

  async function openTitle(item: CatalogueItem) {
    savePlaybackProgress(true);
    recordWatchHistory(item);
    lastProgressWriteRef.current = 0;
    resumeAppliedRef.current = "";
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setWatching(item);
    setWatchResult(null);
    setWatchLoading(true);
    setPlayerError(false);
    setPlayerMuted(true);
    setItalianAudioReady(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setDubMenuOpen(false);
    setDubAvailability(null);
    setDubAvailabilityLoading(false);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    setEpisodeSeason(1);
    setEpisodeNumberValue(1);
    setEpisodeSeasonDraft("1");
    setEpisodeNumberDraft("1");
    setAuthorizedSources([]);
    authorizedSourcesRef.current = [];
    setActiveAuthorizedSourceId("");
    attemptedAuthorizedSourcesRef.current.clear();
    setStreamlyServerId(10);
    streamlyAttemptedServersRef.current = new Set([10]);
    setStreamlySeason(1);
    setStreamlyEpisode(1);
    setStreamlySeasonDraft("1");
    setStreamlyEpisodeDraft("1");
    setStreamlyIframeError(false);

    const watchCacheKey = item.id + "|1|1|it";
    const pendingPrefetch = watchPrefetchInFlightRef.current.get(watchCacheKey);
    if (pendingPrefetch) await pendingPrefetch;
    if (controller.signal.aborted) return;
    const cachedWatch = watchResultCacheRef.current.get(watchCacheKey);
    if (cachedWatch && Date.now() - cachedWatch.cachedAt < 5 * 60_000) {
      const cachedResult = cachedWatch.result;
      if (cachedResult.kind === "direct" || cachedResult.kind === "hls" || cachedResult.kind === "dash") {
        const fallbackSources: AuthorizedSourceOption[] = (cachedResult.fallbackSourceIds || []).map((id) => ({
          id,
          providerId: id.startsWith("partner:") ? "partner-feed" : "stremio-addons",
          name: "Authorised provider"
        }));
        setAuthorizedSources(fallbackSources);
        authorizedSourcesRef.current = fallbackSources;
        attemptedAuthorizedSourcesRef.current.clear();
        if (cachedResult.sourceId) attemptedAuthorizedSourcesRef.current.add(cachedResult.sourceId);
        setActiveAuthorizedSourceId(cachedResult.sourceId || "");
      }
      setWatchResult(cachedResult);
      setWatchLoading(false);
      return;
    }
    if (cachedWatch) watchResultCacheRef.current.delete(watchCacheKey);

    const anilistMatch = /^anilist:(\d+)$/.exec(item.id);
    if (anilistMatch) {
      setDubAvailabilityLoading(true);
      void fetch("/api/dubs?anilistId=" + encodeURIComponent(anilistMatch[1]), {
        cache: "no-store",
        signal: controller.signal
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("Dub availability lookup failed.");
          return await response.json() as MyDubListAvailability;
        })
        .then((availability) => {
          if (!controller.signal.aborted) setDubAvailability(availability);
        })
        .catch((error) => {
          if (!(error instanceof DOMException && error.name === "AbortError") && !controller.signal.aborted) {
            setDubAvailability(null);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setDubAvailabilityLoading(false);
        });
    }

    try {
      const episodeQuery = item.mediaType === "tv" ? "&season=1&episode=1" : "";
      const response = await fetch("/api/watch?id=" + encodeURIComponent(item.id) + episodeQuery + "&title=" + encodeURIComponent(item.title) + "&year=" + encodeURIComponent(item.year || "") + audioLanguageQuery(), {
        cache: "no-store",
        signal: controller.signal
      });
      const result = await response.json() as WatchResult;
      if (!response.ok) throw new Error("Playback lookup failed.");
      if (!controller.signal.aborted) {
        if (result.kind === "direct" || result.kind === "hls" || result.kind === "dash") {
          const fallbackSources: AuthorizedSourceOption[] = (result.fallbackSourceIds || []).map((id) => ({
            id,
            providerId: id.startsWith("partner:") ? "partner-feed" : "stremio-addons",
            name: "Authorised provider"
          }));
          setAuthorizedSources(fallbackSources);
          authorizedSourcesRef.current = fallbackSources;
          attemptedAuthorizedSourcesRef.current.clear();
          if (result.sourceId) attemptedAuthorizedSourcesRef.current.add(result.sourceId);
          setActiveAuthorizedSourceId(result.sourceId || "");
        } else {
          setAuthorizedSources([]);
          authorizedSourcesRef.current = [];
          setActiveAuthorizedSourceId("");
          attemptedAuthorizedSourcesRef.current.clear();
        }
        setWatchResult(result);
        if (result.kind !== "alternative") {
          watchResultCacheRef.current.set(watchCacheKey, { result, cachedAt: Date.now() });
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setWatchResult({
        kind: "alternative",
        message: "ALFAMVIES could not verify an authorised playable source for this title."
      });
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
  }

  async function selectAuthorizedSource(source: AuthorizedSourceOption, automatic = false) {
    if (!automatic) attemptedAuthorizedSourcesRef.current.clear();
    attemptedAuthorizedSourcesRef.current.add(source.id);
    savePlaybackProgress(true);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setActiveAuthorizedSourceId(source.id);
    setWatchLoading(true);
    setPlayerError(false);
    setItalianAudioReady(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    resumeAppliedRef.current = "";

    try {
      const episodeQuery = watching?.mediaType === "tv"
        ? "&season=" + encodeURIComponent(String(episodeSeason)) + "&episode=" + encodeURIComponent(String(episodeNumberValue))
        : "";
      const response = await fetch("/api/watch?id=" + encodeURIComponent(source.id) + episodeQuery + audioLanguageQuery(), {
        cache: "no-store",
        signal: controller.signal
      });
      const result = await response.json() as WatchResult;
      if (!response.ok || (result.kind !== "direct" && result.kind !== "hls" && result.kind !== "dash")) {
        throw new Error("Source resolution failed.");
      }
      if (!controller.signal.aborted) {
        setWatchResult(result);
        if (result.kind === "direct" || result.kind === "hls" || result.kind === "dash") {
          setActiveAuthorizedSourceId(result.sourceId || source.id);
          const cacheKey = watching?.id + "|" + episodeSeason + "|" + episodeNumberValue + "|it";
          watchResultCacheRef.current.set(cacheKey, { result, cachedAt: Date.now() });
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (!controller.signal.aborted) {
        const nextSource = authorizedSourcesRef.current.find((candidate) =>
          !attemptedAuthorizedSourcesRef.current.has(candidate.id)
        );
        if (nextSource) {
          void selectAuthorizedSource(nextSource, true);
          return;
        }
        setPlayerError(true);
        setWatchResult({
          kind: "alternative",
          message: "All configured authorised sources failed. ALFAMVIES could not verify another playable Italian-audio source."
        });
      }
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
  }

  async function reloadAuthorizedEpisode(season = episodeSeason, episode = episodeNumberValue) {
    const sourceId = activeAuthorizedSourceId ||
      ((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") ? watchResult.sourceId || "" : "");
    if (!sourceId) return;
    attemptedAuthorizedSourcesRef.current.clear();
    attemptedAuthorizedSourcesRef.current.add(sourceId);

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setWatchLoading(true);
    setPlayerError(false);
    setItalianAudioReady(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    resumeAppliedRef.current = "";

    try {
      const url = "/api/watch?id=" + encodeURIComponent(sourceId) +
        "&season=" + encodeURIComponent(String(season)) +
        "&episode=" + encodeURIComponent(String(episode)) +
        audioLanguageQuery();
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      const result = await response.json() as WatchResult;
      if (!response.ok || (result.kind !== "direct" && result.kind !== "hls" && result.kind !== "dash")) {
        throw new Error("Could not resolve the episode source.");
      }
      if (!controller.signal.aborted) {
        setWatchResult({ ...result, sourceId: result.sourceId || sourceId });
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (!controller.signal.aborted) setPlayerError(true);
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
  }


  function applySelectedEpisode() {
    const isStreamly = watchResult?.kind === "streamly";
    const seasonDraft = isStreamly ? streamlySeasonDraft : episodeSeasonDraft;
    const episodeDraft = isStreamly ? streamlyEpisodeDraft : episodeNumberDraft;
    const requestedSeason = Number.parseInt(seasonDraft, 10) || 1;
    const season = seasonOptions.some((option) => option.seasonNumber === requestedSeason)
      ? requestedSeason
      : seasonOptions[0]?.seasonNumber || 1;
    const maxEpisode = seasonOptions.find((option) => option.seasonNumber === season)?.episodeCount || 1;
    const episode = Math.min(maxEpisode, Math.max(1, Number.parseInt(episodeDraft, 10) || 1));

    if (isStreamly) {
      setStreamlySeason(season);
      setStreamlyEpisode(episode);
      setStreamlySeasonDraft(String(season));
      setStreamlyEpisodeDraft(String(episode));
      streamlyAttemptedServersRef.current = new Set([streamlyServerId]);
      setStreamlyIframeError(false);
      return;
    }

    setEpisodeSeason(season);
    setEpisodeNumberValue(episode);
    setEpisodeSeasonDraft(String(season));
    setEpisodeNumberDraft(String(episode));
    void reloadAuthorizedEpisode(season, episode);
  }

  function selectStreamlyServer(serverId: number) {
    streamlyAttemptedServersRef.current = new Set([serverId]);
    setStreamlyServerId(serverId);
    setStreamlyIframeError(false);
  }

  function tryNextStreamlyServer() {
    if (streamlyServers.length < 2) return;
    const nextServer = streamlyServers.find((server) => !streamlyAttemptedServersRef.current.has(server.id));
    if (nextServer) {
      streamlyAttemptedServersRef.current.add(nextServer.id);
      setStreamlyServerId(nextServer.id);
      setStreamlyIframeError(false);
      return;
    }
    // A manual retry after all sources failed starts a fresh pass.
    streamlyAttemptedServersRef.current = new Set([streamlyServerId]);
    handleStreamlyFrameError();
  }

  function selectAudioTrack(trackId: number) {
    const selected = audioTracks.find((track) => track.id === trackId);
    if (!selected || !matchesPreferredLanguage([selected.language, selected.name, selected.rawName], "it")) return;

    if (selected.source === "native") {
      const nativeTracks = (videoRef.current as VideoWithNativeAudioTracks | null)?.audioTracks;
      if (!nativeTracks || !nativeTracks[trackId]) return;
      for (let index = 0; index < nativeTracks.length; index += 1) {
        nativeTracks[index].enabled = index === trackId;
      }
    } else if (selected.source === "hls") {
      const hls = hlsRef.current;
      if (!hls) return;
      hls.audioTrack = trackId;
    } else {
      const dash = dashRef.current;
      const track = dash?.getAudioTracks().find((candidate) => candidate.id === trackId);
      if (!dash || !track) return;
      dash.selectAudioTrack(track);
    }

    setActiveAudioTrack(trackId);
    setDubMenuOpen(false);
    try {
      window.localStorage.setItem("alfamvies:preferred-audio-language", "it");
    } catch {
      // Audio selection still works for this playback session when storage is unavailable.
    }
  }

  function selectSubtitleTrack(value: string) {
    const player = videoRef.current;
    if (value === "off") {
      if (hlsRef.current) hlsRef.current.subtitleTrack = -1;
      if (player) {
        for (let index = 0; index < player.textTracks.length; index += 1) {
          player.textTracks[index].mode = "disabled";
        }
      }
      setActiveSubtitleTrack("off");
      try {
        window.localStorage.setItem("alfamvies:preferred-subtitle-language", "off");
      } catch {
        // Subtitle selection remains available for this session.
      }
      return;
    }

    const selected = subtitleTracks.find((track) => track.id === value);
    if (!selected) return;
    if (selected.source === "hls") {
      if (!hlsRef.current) return;
      hlsRef.current.subtitleTrack = selected.trackId;
    } else {
      if (!player || !player.textTracks[selected.trackId]) return;
      for (let index = 0; index < player.textTracks.length; index += 1) {
        player.textTracks[index].mode = index === selected.trackId ? "showing" : "disabled";
      }
    }
    setActiveSubtitleTrack(selected.id);
    try {
      window.localStorage.setItem(
        "alfamvies:preferred-subtitle-language",
        selected.language || selected.name
      );
    } catch {
      // Subtitle selection remains available for this session.
    }
  }

  useEffect(() => {
    const result = watchResult;
    const player = videoRef.current;
    if (!player || (result?.kind !== "direct" && result?.kind !== "hls" && result?.kind !== "dash")) return;

    let active = true;
    let hls: Hls | null = null;
    let dash: DashPlayerHandle | null = null;
    let detachNativeAudioTrackListeners: () => void = () => {};
    let detachNativeSubtitleTrackListeners: () => void = () => {};
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    player.muted = true;
    setPlayerMuted(true);
    setPlayerError(false);

    const readPreference = (key: string): string => {
      try {
        return window.localStorage.getItem(key) || "";
      } catch {
        return "";
      }
    };

    const destroyHls = () => {
      if (hls) {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
        hls = null;
      }
    };

    const destroyDash = () => {
      if (dash) {
        const current = dash;
        dash = null;
        if (dashRef.current === current) dashRef.current = null;
        void current.destroy().catch(() => undefined);
      }
    };

    const declaredAudioLanguages = Array.from(new Set(
      (result.film.audioLanguages || []).map((language) => languagePrimary(language))
    ));
    const hasDeclaredItalianAudio =
      declaredAudioLanguages.length === 1 && declaredAudioLanguages[0] === "it";

    const failItalianAudioPlayback = () => {
      if (!active) return;
      player.pause();
      setItalianAudioReady(false);
      setPlayerError(true);
    };

    const startItalianAudioPlayback = () => {
      if (!active) return;
      setItalianAudioReady(true);
      void player.play().catch(() => {
        if (!active) return;
        setItalianAudioReady(false);
        setPlayerError(true);
      });
    };

    const observeNativeAudioTracks = (): (() => void) => {
      const nativeTracks = (player as VideoWithNativeAudioTracks).audioTracks;
      let metadataLoaded = false;

      const syncNativeAudioTracks = () => {
        if (!active) return;
        const options: AudioTrackOption[] = [];
        if (nativeTracks) {
          for (let index = 0; index < nativeTracks.length; index += 1) {
            const track = nativeTracks[index];
            options.push({
              id: index,
              name: audioTrackLabel(track.label, track.language, index),
              rawName: track.label || track.language || "",
              language: track.language || undefined,
              source: "native"
            });
          }
        }

        const italianOptions = options.filter((track) =>
          matchesPreferredLanguage([track.language, track.name, track.rawName], "it")
        );
        setAudioTracks(italianOptions);

        if (nativeTracks && nativeTracks.length > 0) {
          let selectedTrack = italianOptions[0];
          const singleTrack = nativeTracks.length === 1 ? nativeTracks[0] : null;
          const singleTrackHasUnknownLanguage =
            singleTrack !== null &&
            !singleTrack.language &&
            (!singleTrack.label || /^track\s+\d+$/i.test(singleTrack.label) || /^(?:und|unknown)$/i.test(singleTrack.label));
          if (!selectedTrack && singleTrackHasUnknownLanguage && hasDeclaredItalianAudio) {
            selectedTrack = {
              id: 0, name: "Italian", rawName: "Italian", language: "it", source: "native"
            };
            setAudioTracks([selectedTrack]);
          }
          if (!selectedTrack) {
            for (let index = 0; index < nativeTracks.length; index += 1) {
              nativeTracks[index].enabled = false;
            }
            setActiveAudioTrack(-1);
            if (metadataLoaded) failItalianAudioPlayback();
            return;
          }
          for (let index = 0; index < nativeTracks.length; index += 1) {
            nativeTracks[index].enabled = index === selectedTrack.id;
          }
          setActiveAudioTrack(selectedTrack.id);
          startItalianAudioPlayback();
          return;
        }

        setActiveAudioTrack(-1);
        if (metadataLoaded) {
          if (hasDeclaredItalianAudio) startItalianAudioPlayback();
          else failItalianAudioPlayback();
        }
      };

      const onTrackListChange: EventListener = () => syncNativeAudioTracks();
      if (nativeTracks) {
        nativeTracks.addEventListener("addtrack", onTrackListChange);
        nativeTracks.addEventListener("removetrack", onTrackListChange);
        nativeTracks.addEventListener("change", onTrackListChange);
      }
      const onLoadedMetadata: EventListener = () => {
        metadataLoaded = true;
        syncNativeAudioTracks();
      };
      player.addEventListener("loadedmetadata", onLoadedMetadata);
      return () => {
        if (nativeTracks) {
          nativeTracks.removeEventListener("addtrack", onTrackListChange);
          nativeTracks.removeEventListener("removetrack", onTrackListChange);
          nativeTracks.removeEventListener("change", onTrackListChange);
        }
        player.removeEventListener("loadedmetadata", onLoadedMetadata);
      };
    };

    const observeNativeSubtitleTracks = (): (() => void) => {
      const nativeTracks = player.textTracks;
      const syncNativeSubtitleTracks = () => {
        if (!active) return;
        const options: SubtitleTrackOption[] = [];
        for (let index = 0; index < nativeTracks.length; index += 1) {
          const track = nativeTracks[index];
          if (track.kind !== "subtitles" && track.kind !== "captions") continue;
          options.push({
            id: "native:" + index,
            trackId: index,
            name: audioTrackLabel(track.label, track.language, options.length),
            language: track.language || undefined,
            source: "native"
          });
        }
        setSubtitleTracks(options);

        const preferredLanguage = readPreference("alfamvies:preferred-subtitle-language");
        const preferredTrack = preferredLanguage
          ? options.find((track) => matchesPreferredLanguage([track.language, track.name], preferredLanguage))
          : undefined;
        if (preferredTrack) {
          for (let index = 0; index < nativeTracks.length; index += 1) {
            nativeTracks[index].mode = index === preferredTrack.trackId ? "showing" : "disabled";
          }
        }
        const showing = options.find((track) => nativeTracks[track.trackId]?.mode === "showing");
        setActiveSubtitleTrack(showing?.id || "off");
      };

      const onTrackListChange: EventListener = () => syncNativeSubtitleTracks();
      nativeTracks.addEventListener("addtrack", onTrackListChange);
      nativeTracks.addEventListener("removetrack", onTrackListChange);
      nativeTracks.addEventListener("change", onTrackListChange);
      player.addEventListener("loadedmetadata", onTrackListChange);
      syncNativeSubtitleTracks();

      return () => {
        nativeTracks.removeEventListener("addtrack", onTrackListChange);
        nativeTracks.removeEventListener("removetrack", onTrackListChange);
        nativeTracks.removeEventListener("change", onTrackListChange);
        player.removeEventListener("loadedmetadata", onTrackListChange);
      };
    };

    if (result.kind === "direct") {
      detachNativeAudioTrackListeners = observeNativeAudioTracks();
      detachNativeSubtitleTrackListeners = observeNativeSubtitleTracks();
      player.load();
      return () => {
        active = false;
        detachNativeAudioTrackListeners();
        detachNativeSubtitleTrackListeners();
        destroyHls();
      };
    }

    if (result.kind === "dash") {
      const failDashPlayback = () => {
        if (!active) return;
        destroyDash();
        setItalianAudioReady(false);
        setPlayerError(true);
      };

      void import("shaka-player").then(async ({ default: shaka }) => {
        if (!active) return;
        shaka.polyfill.installAll();
        if (!shaka.Player.isBrowserSupported()) {
          failDashPlayback();
          return;
        }

        const shakaPlayer = new shaka.Player();
        dash = shakaPlayer as unknown as DashPlayerHandle;
        dashRef.current = dash;
        // Prefer the highest rendition the connection can sustain, without
        // restricting quality to the on-screen video box or physical screen.
        // The 25 Mbps estimate is only the startup fallback when the browser
        // cannot provide its own network estimate; measured throughput takes over.
        shakaPlayer.configure({
          abr: {
            enabled: true,
            defaultBandwidthEstimate: 25_000_000,
            restrictToElementSize: false,
            restrictToScreenSize: false
          }
        });
        if (result.drm?.system === "widevine") {
          shakaPlayer.configure({
            drm: {
              servers: { "com.widevine.alpha": result.drm.licenseUrl }
            }
          });
        }
        shakaPlayer.addEventListener("error", failDashPlayback);

        try {
          await shakaPlayer.attach(player);
          await shakaPlayer.load(result.manifestUrl);
          if (!active) return;

          const syncDashAudioTracks = (): boolean => {
            const tracks = shakaPlayer.getAudioTracks().filter(
              (track): track is typeof track & { id: number } => typeof track.id === "number"
            );
            const options: AudioTrackOption[] = tracks.map((track, index) => ({
              id: track.id,
              name: audioTrackLabel(track.label || undefined, track.language, index),
              rawName: track.label || track.language || "",
              language: track.language || undefined,
              source: "dash"
            }));
            const italianOptions = options.filter((track) =>
              matchesPreferredLanguage([track.language, track.name, track.rawName], "it")
            );
            setAudioTracks(italianOptions);

            if (tracks.length > 0 && italianOptions.length === 0) {
              failItalianAudioPlayback();
              return false;
            }
            const preferredTrack = italianOptions[0];
            if (preferredTrack) {
              const matchingTrack = shakaPlayer.getAudioTracks().find((track) => track.id === preferredTrack.id);
              if (matchingTrack) shakaPlayer.selectAudioTrack(matchingTrack);
              setActiveAudioTrack(preferredTrack.id);
              setItalianAudioReady(true);
              return true;
            }
            if (tracks.length === 0 && hasDeclaredItalianAudio) {
              setActiveAudioTrack(-1);
              setItalianAudioReady(true);
              return true;
            }
            failItalianAudioPlayback();
            return false;
          };

          shakaPlayer.addEventListener("trackschanged", () => { syncDashAudioTracks(); });
          shakaPlayer.addEventListener("variantchanged", () => { syncDashAudioTracks(); });
          if (!syncDashAudioTracks()) return;
          detachNativeSubtitleTrackListeners = observeNativeSubtitleTracks();
          startItalianAudioPlayback();
        } catch {
          failDashPlayback();
        }
      }).catch(failDashPlayback);

      return () => {
        active = false;
        detachNativeAudioTrackListeners();
        detachNativeSubtitleTrackListeners();
        destroyDash();
        destroyHls();
      };
    }

    const failHlsPlayback = () => {
      if (!active) return;
      destroyHls();
      setItalianAudioReady(false);
      setPlayerError(true);
    };

    void import("hls.js").then(({ default: HlsModule }) => {
      if (!active) return;
      if (!HlsModule.isSupported()) {
        if (player.canPlayType("application/vnd.apple.mpegurl")) {
          detachNativeAudioTrackListeners = observeNativeAudioTracks();
          detachNativeSubtitleTrackListeners = observeNativeSubtitleTracks();
          player.src = result.playlistUrl;
          player.load();
        } else {
          failHlsPlayback();
        }
        return;
      }

      hls = new HlsModule({
        enableWorker: true,
        // Never cap quality to the CSS/video element size on mobile.
        capLevelToPlayerSize: false,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30
      });
      hlsRef.current = hls;

      const syncAudioTracks = (enforceItalian = false): boolean => {
        if (!active || !hls) return false;
        const availableTracks = hls.audioTracks;
        const options = availableTracks.map((track, index) => ({
          id: track.id,
          name: audioTrackLabel(track.name, track.lang, index),
          rawName: track.name || track.lang || "",
          language: track.lang || undefined,
          source: "hls" as const
        }));
        const italianOptions = options.filter((track) =>
          matchesPreferredLanguage([track.language, track.name, track.rawName], "it")
        );
        setAudioTracks(italianOptions);

        if (availableTracks.length > 0) {
          const preferredTrack = italianOptions[0];
          if (!preferredTrack) {
            if (enforceItalian) failItalianAudioPlayback();
            return false;
          }
          if (hls.audioTrack !== preferredTrack.id) hls.audioTrack = preferredTrack.id;
          setActiveAudioTrack(preferredTrack.id);
          setItalianAudioReady(true);
          return true;
        }

        if (hasDeclaredItalianAudio) {
          setActiveAudioTrack(-1);
          setItalianAudioReady(true);
          return true;
        }
        if (enforceItalian) failItalianAudioPlayback();
        return false;
      };

      const syncSubtitleTracks = () => {
        if (!active || !hls) return;
        const availableTracks = hls.subtitleTracks || [];
        const options: SubtitleTrackOption[] = availableTracks.map((track, index) => ({
          id: "hls:" + track.id,
          trackId: track.id,
          name: audioTrackLabel(track.name, track.lang, index),
          language: track.lang || undefined,
          source: "hls"
        }));
        setSubtitleTracks(options);

        const preferredLanguage = readPreference("alfamvies:preferred-subtitle-language");
        if (preferredLanguage && hls.subtitleTrack < 0) {
          const preferredTrack = options.find((track) =>
            matchesPreferredLanguage([track.language, track.name], preferredLanguage)
          );
          if (preferredTrack) hls.subtitleTrack = preferredTrack.trackId;
        }
        const activeTrack = options.find((track) => track.trackId === hls?.subtitleTrack);
        setActiveSubtitleTrack(activeTrack?.id || "off");
      };

      hls.on(HlsModule.Events.MEDIA_ATTACHED, () => hls?.loadSource(result.playlistUrl));
      hls.on(HlsModule.Events.AUDIO_TRACKS_UPDATED, () => { syncAudioTracks(false); });
      hls.on(HlsModule.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
        if (!active || !hls) return;
        const selectedTrack = hls.audioTracks.find((track) => track.id === data.id);
        if (!selectedTrack || !matchesPreferredLanguage([selectedTrack.lang, selectedTrack.name], "it")) {
          const italianTrack = hls.audioTracks.find((track) =>
            matchesPreferredLanguage([track.lang, track.name], "it")
          );
          if (italianTrack) {
            hls.audioTrack = italianTrack.id;
            setActiveAudioTrack(italianTrack.id);
            return;
          }
          failItalianAudioPlayback();
          return;
        }
        setActiveAudioTrack(data.id);
      });
      hls.on(HlsModule.Events.SUBTITLE_TRACKS_UPDATED, syncSubtitleTracks);
      hls.on(HlsModule.Events.SUBTITLE_TRACK_SWITCH, (_event, data) => {
        if (!active) return;
        setActiveSubtitleTrack(data.id < 0 ? "off" : "hls:" + data.id);
      });
      hls.on(HlsModule.Events.SUBTITLE_TRACKS_CLEARED, () => {
        if (!active) return;
        setSubtitleTracks([]);
        setActiveSubtitleTrack("off");
      });
      hls.on(HlsModule.Events.MANIFEST_PARSED, () => {
        if (!active || !syncAudioTracks(true)) return;
        // Start from the highest advertised video resolution, then leave
        // quality in automatic mode so ABR can step down if the connection needs it.
        if (hls) {
          const highestLevelIndex = hls.levels.reduce((bestIndex, level, index, levels) => {
            const best = levels[bestIndex];
            if (level.height !== best.height) return level.height > best.height ? index : bestIndex;
            return level.bitrate > best.bitrate ? index : bestIndex;
          }, 0);
          hls.currentLevel = -1;
          hls.startLevel = highestLevelIndex;
          hls.autoLevelCapping = -1;
        }
        syncSubtitleTracks();
        startItalianAudioPlayback();
      });
      hls.on(HlsModule.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          failHlsPlayback();
        }
      });
      hls.attachMedia(player);
    }).catch(() => failHlsPlayback());

    return () => {
      active = false;
      detachNativeAudioTrackListeners();
      detachNativeSubtitleTrackListeners();
      destroyDash();
      destroyHls();
    };
  }, [watchResult]);
  useEffect(() => {
    const persist = () => savePlaybackProgress(true);
    window.addEventListener("pagehide", persist);
    return () => window.removeEventListener("pagehide", persist);
  }, [savePlaybackProgress]);

  useEffect(() => {
    if (!watching) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [watching]);

  useEffect(() => {
    if (!watching) return;
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") closeWatch();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [watching, closeWatch]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void searchTitles(query);
  }

  function enableSound() {
    const player = videoRef.current;
    if (!player || !italianAudioReady || playerError) return;
    player.muted = false;
    setPlayerMuted(false);
    void player.play().catch(() => setPlayerError(true));
  }


  const availabilityTitle = watchResult?.kind === "streamly" || watchResult?.kind === "providers"
    ? watchResult.title
    : "";
  const availabilityMediaType = watchResult?.kind === "streamly" || watchResult?.kind === "providers"
    ? (watchResult.mediaType === "tv" ? "tv" : "movie")
    : "";
  const availabilityTmdbId = watchResult?.kind === "streamly" ? watchResult.tmdbId : "";
  const availabilityYear = watching?.year || "";

  // Provider availability is useful UI enrichment, but it must never delay the
  // player. Fetch it after the fallback player has already been selected.
  useEffect(() => {
    if (!availabilityTitle || !availabilityMediaType) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      title: availabilityTitle,
      type: availabilityMediaType,
      year: availabilityYear
    });
    if (availabilityTmdbId) params.set("tmdbId", availabilityTmdbId);

    void fetch("/api/availability?" + params.toString(), {
      signal: controller.signal,
      cache: "default"
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Availability lookup failed.");
        return await response.json() as {
          providers?: Provider[];
          justWatchOffers?: JustWatchOffer[];
        };
      })
      .then((availability) => {
        if (controller.signal.aborted) return;
        setWatchResult((current) => {
          if (!current || (current.kind !== "streamly" && current.kind !== "providers") ||
              current.title !== availabilityTitle) return current;
          if (current.kind === "streamly" && current.tmdbId !== availabilityTmdbId) return current;
          return {
            ...current,
            providers: availability.providers || [],
            justWatchOffers: availability.justWatchOffers || []
          };
        });
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [availabilityTitle, availabilityMediaType, availabilityTmdbId, availabilityYear]);

  const featured = discovery?.featured || null;
  const featuredItems = discovery?.featuredItems?.length ? discovery.featuredItems : featured ? [featured] : [];
  const activeFilmd = featuredItems[Math.min(featuredIndex, Math.max(0, featuredItems.length - 1))] || featured;
  const shelves = discovery?.shelves || [];
  const continueWatchingItems = continueWatching.map((entry) => ({
    ...entry.item,
    progressPercent: Math.min(100, Math.max(1, Math.round((entry.position / entry.duration) * 100)))
  }));
  const watchHistoryItems = watchHistory.map((entry) => {
    const progress = continueWatching.find((candidate) => candidate.item.id === entry.item.id);
    return {
      ...entry.item,
      ...(progress ? { progressPercent: Math.min(100, Math.max(1, Math.round((progress.position / progress.duration) * 100))) } : {})
    };
  });

  const humanDubs = watchResult && (watchResult.kind === "direct" || watchResult.kind === "hls" || watchResult.kind === "dash")
    ? watchResult.film.humanDubs || []
    : [];
  return (
     <main className="streaming-app cl-home" data-search-categories={categoryLabels.map((item) => item.label).join(" ")}>
      <header className="cl-header">
        <div className="cl-header-glass" />
        <div className="cl-header-inner cl-gutter">
          <a className="wordmark" href="#home" aria-label="Home ALFAMVIES" onClick={(event) => { event.preventDefault(); navigateToSection("home"); }}>
            <img className="wordmark-symbol brand-logo" src="/icon.svg" alt="" aria-hidden="true" />
            <span>ALFAMVIES<span className="wordmark-period">.</span></span>
          </a>
          <nav className="cl-primary-nav" aria-label="Main navigation">
            <a className="is-active" href="#home" onClick={(event) => { event.preventDefault(); navigateToSection("home"); }}>Home</a>
            <a href="#discover" onClick={(event) => { event.preventDefault(); navigateToSection("discover"); }}>Movies</a>
            <a href="#current-tv" onClick={(event) => { event.preventDefault(); navigateToSection("current-tv"); }}>TV Shows</a>
            <a href="#animation-films" onClick={(event) => { event.preventDefault(); navigateToSection("animation-films"); }}>Animation</a>
            <a href="#watch-history" onClick={(event) => { event.preventDefault(); navigateToSection("watch-history"); }}>Watch History</a>
            <a href="#my-list" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }}>My List</a>
          </nav>
          <div className="cl-header-actions">
            <button className="cl-header-search" type="button" onClick={() => setSearchOpen((open) => !open)} aria-label="Search the catalogue">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
              <span>Search</span><kbd>Ctrl K</kbd>
            </button>
            <PWAInstallButton />
            <a className="cl-header-library" href="#my-list" aria-label="Open library" title="Library" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.5L6 21z" /></svg>
              {myList.length > 0 && <span>{myList.length}</span>}
            </a>
            <button className="cl-mobile-menu-button" type="button" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Open or close navigation" aria-expanded={mobileNavOpen}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={mobileNavOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
            </button>
          </div>
        </div>
        {mobileNavOpen && (
          <nav className="cl-mobile-nav" aria-label="Mobile navigation">
            <a href="#home" onClick={(event) => { event.preventDefault(); navigateToSection("home"); }}>Home</a>
            <a href="#discover" onClick={(event) => { event.preventDefault(); navigateToSection("discover"); }}>Movies</a>
            <a href="#current-tv" onClick={(event) => { event.preventDefault(); navigateToSection("current-tv"); }}>TV Shows</a>
            <a href="#animation-films" onClick={(event) => { event.preventDefault(); navigateToSection("animation-films"); }}>Animation</a>
            <a href="#watch-history" onClick={(event) => { event.preventDefault(); navigateToSection("watch-history"); }}>Watch History</a>
            <a href="#my-list" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }}>My List</a>
          </nav>
        )}
      </header>

      <aside className="cl-rail" aria-label="Quick navigation">
        <a className="is-current" href="#home" aria-label="Home" title="Home" onClick={(event) => { event.preventDefault(); navigateToSection("home"); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg></a>
        <a href="#discover" aria-label="Discover titles" title="Discover" onClick={(event) => { event.preventDefault(); navigateToSection("discover"); }}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7.5"/><path d="m16.5 16.5 4 4M11 7v8M7 11h8"/></svg></a>
        <a href="#genres" aria-label="Genres" title="Genres" onClick={(event) => { event.preventDefault(); navigateToSection("genres"); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-8.8-9.1C2.1 7.1 4.4 4 7.7 4c1.9 0 3.4 1 4.3 2.4C12.9 5 14.4 4 16.3 4c3.3 0 5.6 3.1 4.5 6.9C19.5 15.4 12 20 12 20z"/></svg></a>
        <a href="#my-list" aria-label="My List" title="My List" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.6L6 21z"/></svg></a>
        <a href="/credits" aria-label="Credits and data sources" title="Credits and sources"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 4.8 1.4c-1.1 1.2-2.3 1.5-2.3 3.1M12 17.5h.01"/></svg></a>
      </aside>

      {searchOpen && (
        <div className="cl-search-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSearchOpen(false);
        }}>
          <section className="cl-search-panel" role="dialog" aria-modal="true" aria-label="Search the catalogue">
            <form onSubmit={submitSearch}>
              <div className="cl-search-input-wrap">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
                <input ref={searchRef} autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="What do you want to watch?" aria-label="Search titles" />
                {query && <button className="cl-search-clear" type="button" onClick={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }} aria-label="Clear search">×</button>}
                <button className="cl-search-close" type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">×</button>
              </div>
              <div className="cl-search-actions">
                <div className="cl-search-category">
                  <span>SEARCH IN</span>
                  <div className="cl-search-category-options" role="group" aria-label="Search category">
                    {categoryLabels.map((item) => <button key={item.id} type="button" className={category === item.id ? "active" : ""} aria-pressed={category === item.id} onClick={() => setCategory(item.id)}>{item.label}</button>)}
                  </div>
                </div>
                <button className="cl-search-submit" type="submit" disabled={!query.trim() || searchLoading}>
                  {searchLoading ? <><span className="cl-search-spinner" />Searching</> : <>Search <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></>}
                </button>
              </div>
            </form>
            <p className="cl-search-hint">Press Enter to search <kbd>ESC</kbd> to close</p>
          </section>
        </div>
      )}

      <section className="cl-hero" id="home" aria-roledescription="carousel">
        {activeFilmd?.backdrop ? (
          <img
            key={activeFilmd.id}
            className="cl-hero-background"
            src={activeFilmd.backdrop}
            alt=""
            aria-hidden="true"
            width={1920}
            height={1080}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        ) : (
          <div className="cl-hero-background" aria-hidden="true" />
        )}
        <div className="cl-hero-vignette" />
        <div className="cl-hero-inner cl-gutter">
          <div className="cl-hero-copy">
            {discoveryLoading && <div className="cl-hero-loading"><span /><span /><span /><span /></div>}
            {!discoveryLoading && activeFilmd && (
              <>
                <div className="cl-hero-progress" aria-label="Featured titles">
                  {featuredItems.slice(0, 8).map((item, index) => (
                    <button type="button" key={item.id} className={index === featuredIndex ? "is-active" : ""} onClick={() => setFilmdIndex(index)} aria-label={"Mostra " + item.title} aria-current={index === featuredIndex ? "true" : undefined}><span /></button>
                  ))}
                </div>
                <div className="cl-eyebrow cl-hero-eyebrow">
                  <span className="cl-eyebrow-line" />Trending Today<span className="cl-eyebrow-slash">/</span><b>No. {String(featuredIndex + 1).padStart(2, "0")}</b>
                </div>
                <h1 key={activeFilmd.id}>{activeFilmd.title}</h1>
                <div className="cl-hero-meta">
                  {activeFilmd.rating !== null && <span className="cl-hero-rating"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.55 4.45 1.08 6.28L12 17.15l-5.63 2.98 1.08-6.28L2.9 9.4l6.3-.9z" /></svg>{activeFilmd.rating.toFixed(1)}</span>}
                  <i /><span>{activeFilmd.year || "Movie"}</span><i /><span>{activeFilmd.mediaType === "tv" ? "TV Shows" : "Movie"}</span>
                </div>
                <p className="cl-hero-description">{activeFilmd.overview}</p>
                <div className="cl-hero-actions">
                  <button className="cl-button cl-button-primary" type="button" data-watch-id={activeFilmd.id} data-watch-title={activeFilmd.title} data-watch-type={activeFilmd.mediaType} data-watch-year={activeFilmd.year} onClick={() => openTitle(activeFilmd)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg><span>Watch</span></button>
                  
                  <button className={myList.some((item) => item.id === activeFilmd.id) ? "cl-button cl-button-icon is-saved" : "cl-button cl-button-icon"} type="button" onClick={() => toggleMyList(activeFilmd)} aria-label="Add or remove from My List" title="Add to library">
                    <svg viewBox="0 0 24 24" aria-hidden="true">{myList.some((item) => item.id === activeFilmd.id) ? <path d="m5 12 4.5 4.5L19 7" /> : <path d="M12 5v14M5 12h14" />}</svg>
                  </button>
                </div>
              </>
            )}
            {!discoveryLoading && !activeFilmd && (
              <><div className="cl-eyebrow cl-hero-eyebrow"><span className="cl-eyebrow-line" />ALFAMVIES</div><h1>Find your next favourite movie.</h1><p className="cl-hero-description">{discoveryError || "Discover movies, TV shows and anime."}</p></>
            )}
          </div>
          {!discoveryLoading && featuredItems.length > 1 && (
            <aside className="cl-up-next">
              <div className="cl-up-next-title"><span>Up Next</span><small>FEATURED</small></div>
              {Array.from({ length: Math.min(3, featuredItems.length - 1) }).map((_, index) => {
                const item = featuredItems[(featuredIndex + index + 1) % featuredItems.length];
                return (
                  <button type="button" key={item.id} className="cl-next-card" onClick={() => setFilmdIndex((featuredIndex + index + 1) % featuredItems.length)}>
                    <span className="cl-next-art">{item.poster || item.backdrop ? <img src={item.poster || item.backdrop || ""} alt="" width={342} height={513} loading="lazy" decoding="async" /> : <span>ALFA</span>}</span>
                    <span className="cl-next-copy"><small>No. {String((featuredIndex + index + 1) % featuredItems.length + 1).padStart(2, "0")}</small><strong>{item.title}</strong><em>{item.year} / {item.mediaType === "tv" ? "TV Shows" : "Movie"}</em></span>
                    <span className="cl-next-arrow">↗</span>
                  </button>
                );
              })}
            </aside>
          )}
        </div>
      </section>

      <div className="cl-main-content" id="discover">
        {searchError && <div className="cl-gutter"><div className="notice-error" role="alert">{searchError}</div></div>}
        {searched && (
          <section className="cl-section cl-search-results" aria-live="polite">
            <div className="cl-section-heading cl-gutter">
              <div className="cl-section-heading-copy"><div className="cl-eyebrow cl-section-number">SEARCH RESULTS · {categoryLabel(category).toUpperCase()}</div><h2>“{query}”</h2><p>{searchItems.length} titles found</p></div>
              <button type="button" className="cl-clear-search" onClick={() => { setSearched(false); setSearchItems([]); setQuery(""); }}>Clear ×</button>
            </div>
            {searchLoading && <div className="loading-shelf"><span /><span /><span /><span /><span /></div>}
            {!searchLoading && searchItems.length > 0 && <div className="title-grid cl-gutter cl-results-grid">{searchItems.map((item) => <TitleCard item={item} key={item.id} openTitle={openTitle} saved={myList.some((saved) => saved.id === item.id)} onToggleSave={() => toggleMyList(item)} />)}</div>}
            {!searchLoading && searchItems.length === 0 && !searchError && <div className="cl-gutter cl-no-results"><strong>{searchMessage ? "This category is not connected yet" : "No matching titles found"}</strong><span>{searchMessage || "Try another search."}</span></div>}
          </section>
        )}
        {!searched && discoveryLoading && <div className="cl-gutter cl-loading-rows"><div className="loading-shelf"><span /><span /><span /><span /><span /></div><div className="loading-shelf"><span /><span /><span /><span /><span /></div></div>}
        {!searched && !discoveryLoading && discoveryError && <div className="cl-gutter"><div className="catalogue-error" role="alert"><strong>Catalogue temporarily unavailable</strong><p>{discoveryError}</p></div></div>}
        {!searched && continueWatchingItems.length > 0 && <BrowseShelf shelf={{ id: "continue-watching", title: "Continue Watching", eyebrow: "PICK UP WHERE YOU LEFT OFF", description: "Playback progress saved in this browser", items: continueWatchingItems }} number={1} openTitle={openTitle} />}
        {!searched && watchHistoryItems.length > 0 && <BrowseShelf shelf={{ id: "watch-history", title: "Watch History", eyebrow: "RECENTLY OPENED", description: "Titles opened on this device. Progress is shown when in-player playback supports it.", items: watchHistoryItems }} number={continueWatchingItems.length > 0 ? 2 : 1} openTitle={openTitle} onClear={clearWatchHistory} />}
        {!searched && watchHistoryItems.length === 0 && (
          <section id="watch-history" className="cl-section cl-history-empty">
            <div className="cl-section-heading cl-gutter">
              <div className="cl-section-heading-copy"><div className="cl-eyebrow cl-section-number">RECENTLY OPENED</div><h2>Watch History</h2><p>Titles you open appear here on this device.</p></div>
            </div>
            <div className="cl-gutter cl-no-results"><strong>Your watch history is empty.</strong><span>Open any movie, TV show or anime to add it here automatically.</span></div>
          </section>
        )}
        {!searched && myList.length > 0 && <BrowseShelf shelf={{ id: "my-list", title: "Your Library", eyebrow: "SAVED FOR LATER", description: "Your personal watchlist", items: myList }} number={Number(continueWatchingItems.length > 0) + Number(watchHistoryItems.length > 0) + 1} openTitle={openTitle} />}
        {!searched && myList.length === 0 && <div id="my-list" className="cl-library-anchor" />}
        {!searched && !discoveryLoading && shelves.map((shelf, index) => <BrowseShelf shelf={shelf} number={index + 1 + (myList.length > 0 ? 1 : 0) + (continueWatchingItems.length > 0 ? 1 : 0) + (watchHistoryItems.length > 0 ? 1 : 0)} key={shelf.id} openTitle={openTitle} />)}
        {!searched && !discoveryLoading && !discoveryError && shelves.length === 0 && <div className="cl-gutter cl-no-results"><strong>No collections are available right now.</strong><span>Try a search above.</span></div>}
        <DeferredGenreBrowser openTitle={openTitle} />
      </div>

      <footer className="cl-footer cl-gutter">
        <a className="wordmark" href="#home" onClick={(event) => { event.preventDefault(); navigateToSection("home"); }}><img className="wordmark-symbol brand-logo" src="/icon.svg" alt="" aria-hidden="true" /><span>ALFAMVIES<span className="wordmark-period">.</span></span></a>
        <span>DISCOVER WHAT TO WATCH NEXT.</span>
        <div><a href="/credits">Credits & Sources</a><small>© {new Date().getFullYear()} ALFAMVIES</small></div>
      </footer>

      {watching && (
        <div className="watch-player-overlay">
          <section ref={playerShellRef} className="watch-player-shell" role="dialog" aria-modal="true" aria-labelledby="watch-title">
            <header className="watch-topbar">
              <div className="watch-topbar-left">
                <button className="watch-back" type="button" onClick={closeWatch} aria-label="Back to ALFAMVIES">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7" /></svg>
                  <span>Back</span>
                </button>
                <span className="watch-topbar-divider" />
                <div className="watch-now-title">
                  <strong id="watch-title">{watching.title}</strong>
                  <small>{watching.year || "Movie"} · {watching.mediaType === "tv" ? "TV Shows" : watching.mediaType === "live" ? "Live" : "Movie"}{((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && watchResult.mediaType === "tv") ? " · S" + String(episodeSeason).padStart(2, "0") + " E" + String(episodeNumberValue).padStart(2, "0") : ""}</small>
                </div>
              </div>

              <div className="watch-topbar-actions">
                {(((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && watchResult.mediaType === "tv") ||
                  (watchResult?.kind === "streamly" && watchResult.mediaType === "tv")) && (
                  <div className="watch-episode-control">
                    <button className="watch-episode-trigger" type="button" onClick={() => setEpisodePickerOpen((open) => !open)} aria-expanded={episodePickerOpen} aria-haspopup="dialog" aria-label="Choose season and episode" title="Choose season and episode">
                      <span>S{String(watchResult?.kind === "streamly" ? streamlySeason : episodeSeason).padStart(2, "0")}</span><i>·</i>
                      <span>E{String(watchResult?.kind === "streamly" ? streamlyEpisode : episodeNumberValue).padStart(2, "0")}</span>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
                    </button>
                    {episodePickerOpen && (
                      <div className="watch-episode-picker" role="dialog" aria-label="Choose season and episode">
                        {(() => {
                          const isStreamly = watchResult?.kind === "streamly";
                          const seasonValue = Number(isStreamly ? streamlySeasonDraft : episodeSeasonDraft);
                          const episodeValue = Number(isStreamly ? streamlyEpisodeDraft : episodeNumberDraft);
                          const seasonIndex = seasonOptions.findIndex((item) => item.seasonNumber === seasonValue);
                          const selectedSeason = seasonOptions[seasonIndex];
                          const episodeCount = selectedSeason?.episodeCount || 0;
                          const setSeason = (nextIndex: number) => {
                            const next = String(seasonOptions[nextIndex]?.seasonNumber ?? seasonValue);
                            if (isStreamly) { setStreamlySeasonDraft(next); setStreamlyEpisodeDraft("1"); }
                            else { setEpisodeSeasonDraft(next); setEpisodeNumberDraft("1"); }
                          };
                          const setEpisode = (next: number) => {
                            const value = String(Math.max(1, Math.min(episodeCount, next)));
                            if (isStreamly) setStreamlyEpisodeDraft(value);
                            else setEpisodeNumberDraft(value);
                          };
                          return <div className="watch-picker-steppers">
                            <div className="watch-picker-step">
                              <span className="watch-picker-step-label">SEASON</span>
                              <div className="watch-picker-step-control">
                                <button type="button" aria-label="Previous season" disabled={seasonOptionsLoading || seasonIndex <= 0} onClick={() => setSeason(seasonIndex - 1)}>‹</button>
                                <strong>Season {String(seasonValue).padStart(2, "0")}</strong>
                                <button type="button" aria-label="Next season" disabled={seasonOptionsLoading || seasonIndex < 0 || seasonIndex >= seasonOptions.length - 1} onClick={() => setSeason(seasonIndex + 1)}>›</button>
                              </div>
                            </div>
                            <div className="watch-picker-step">
                              <span className="watch-picker-step-label">EPISODE</span>
                              <div className="watch-picker-step-control">
                                <button type="button" aria-label="Previous episode" disabled={seasonOptionsLoading || episodeValue <= 1} onClick={() => setEpisode(episodeValue - 1)}>‹</button>
                                <strong>{String(episodeValue).padStart(2, "0")} <small>/ {String(episodeCount).padStart(2, "0")}</small></strong>
                                <button type="button" aria-label="Next episode" disabled={seasonOptionsLoading || episodeValue >= episodeCount} onClick={() => setEpisode(episodeValue + 1)}>›</button>
                              </div>
                            </div>
                            <button className="watch-picker-play" type="button" disabled={seasonOptionsLoading || seasonOptions.length === 0} onClick={() => { applySelectedEpisode(); setEpisodePickerOpen(false); }}>Go <span>→</span></button>
                          </div>;
                        })()}
                      </div>
                    )}
                    <button className="watch-icon-control watch-next-episode" type="button" disabled={seasonOptionsLoading || seasonOptions.length === 0 || (watchResult?.kind === "streamly" ? streamlyEpisode : episodeNumberValue) >= (seasonOptions.find((season) => season.seasonNumber === (watchResult?.kind === "streamly" ? streamlySeason : episodeSeason))?.episodeCount || 1)} title="Next episode" aria-label="Next episode" onClick={() => {
                      setEpisodePickerOpen(false);
                      const currentSeason = watchResult?.kind === "streamly" ? streamlySeason : episodeSeason;
                      const currentEpisode = watchResult?.kind === "streamly" ? streamlyEpisode : episodeNumberValue;
                      const maxEpisode = seasonOptions.find((season) => season.seasonNumber === currentSeason)?.episodeCount || 1;
                      if (currentEpisode >= maxEpisode) return;
                      const nextEpisode = currentEpisode + 1;
                      if (watchResult?.kind === "streamly") {
                        setStreamlyEpisode(nextEpisode);
                        setStreamlyEpisodeDraft(String(nextEpisode));
                        setStreamlyIframeError(false);
                      } else {
                        setEpisodeNumberValue(nextEpisode);
                        setEpisodeNumberDraft(String(nextEpisode));
                        void reloadAuthorizedEpisode(episodeSeason, nextEpisode);
                      }
                    }}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7M3 5v14" /></svg>
                    </button>
                  </div>
                )}
                {watchResult?.kind === "streamly" && streamlyServers.length > 1 && (
                  <button
                    className="watch-icon-control watch-retry-source"
                    type="button"
                    onClick={tryNextStreamlyServer}
                    aria-label="Try another player"
                    title="Try another player"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.5 9a7 7 0 0 1 11.8-2L20 12M4 12l2.7 5a7 7 0 0 0 11.8-2" /></svg>
                  </button>
                )}
                <div className="watch-dub-control" hidden={watchResult?.kind === "streamly"}>
                  <button
                    className="watch-icon-control watch-dub-trigger"
                    type="button"
                    onClick={() => setDubMenuOpen((open) => !open)}
                    aria-expanded={dubMenuOpen}
                    aria-haspopup="true"
                    aria-label="Open audio language menu"
                    title="Dub / audio language"
                  >
                    <span>AUDIO</span>
                    <svg className="watch-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
                  </button>
                  {dubMenuOpen && (
                    <div className="watch-server-menu watch-dub-menu" role="menu" aria-label="Italian audio only">
                      <div className="watch-menu-heading">ITALIAN AUDIO ONLY</div>
                      <div className="watch-dub-language-list">
                        {DUB_LANGUAGE_OPTIONS.map((language) => {
                          const declaredDub = humanDubs.find((candidate) =>
                            matchesPreferredLanguage([candidate.language], "it")
                          );
                          const track = audioTracks.find((candidate) =>
                            matchesDubLanguage(candidate, language)
                          );
                          const verifiedTrack = declaredDub
                            ? audioTracks.find((candidate) => matchesHumanDubRendition(candidate, declaredDub))
                            : undefined;
                          const selectedTrack = verifiedTrack || track;
                          const selected = Boolean(selectedTrack && selectedTrack.id === activeAudioTrack);
                          const status = selectedTrack
                            ? verifiedTrack
                              ? "Italian dub · supplier attested"
                              : "Italian audio track detected"
                            : watchLoading
                              ? "Checking Italian audio…"
                              : italianAudioReady
                                ? "Italian audio declared · track list unavailable"
                                : "Italian audio not verified · playback blocked";

                          return (
                            <button
                              className={selected ? "watch-server-option watch-dub-option is-active" : "watch-server-option watch-dub-option"}
                              type="button"
                              key={language.code}
                              onClick={() => selectedTrack && selectAudioTrack(selectedTrack.id)}
                              role="menuitemradio"
                              aria-checked={selected}
                              disabled={!selectedTrack}
                            >
                              <span className="watch-server-option-name">
                                <span className="watch-dub-flag" aria-hidden="true">{language.flag}</span>
                                {declaredDub?.label || "Italian"}
                                {selected && <i>SELECTED</i>}
                              </span>
                              <small className={selectedTrack ? "watch-dub-status is-available" : "watch-dub-status"}>{status}</small>
                            </button>
                          );
                        })}
                      </div>
                      <p className="watch-dub-note">ALFAMVIES starts playback only when the source declares Italian audio and the media confirms it, or when the source declares a single Italian audio track. Subtitles are not audio.</p>
                      {dubAvailability && (
                        <p className="watch-dub-note">
                          {dubAvailability.note}{" "}
                          <a href={dubAvailability.sourceUrl} target="_blank" rel="noreferrer">
                            {dubAvailability.attribution}
                          </a>
                        </p>
                      )}
                    </div>
                  )}
                </div>
                {(watchResult?.kind === "hls" || watchResult?.kind === "direct" || watchResult?.kind === "dash") && subtitleTracks.length > 0 && (
                  <label className="watch-subtitle-control">
                    <span>CC</span>
                    <select
                      aria-label="Subtitle language"
                      title="Choose subtitle language"
                      value={activeSubtitleTrack}
                      onChange={(event) => selectSubtitleTrack(event.target.value)}
                    >
                      <option value="off">Off</option>
                      {subtitleTracks.map((track) => (
                        <option value={track.id} key={track.id}>
                          {track.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </header>

            <div className="watch-canvas">
              {watchLoading && (
                <div className="watch-loading">
                  <div className="watch-loading-ring" />
                  <span>PREPARING STREAM</span>
                </div>
              )}

              {!watchLoading && (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && (
                <video
                  ref={videoRef}
                  className="watch-video"
                  src={watchResult.kind === "direct" ? watchResult.film.videoUrl : undefined}
                  controls={italianAudioReady}
                  playsInline
                  preload="auto"
                  muted={playerMuted}
                  onLoadedMetadata={resumePlayback}
                  onTimeUpdate={() => savePlaybackProgress(false)}
                  onPause={() => savePlaybackProgress(true)}
                  onSeeked={() => savePlaybackProgress(true)}
                  onEnded={() => setContinueWatching((current) => current.filter((entry) => entry.item.id !== watching?.id))}
                  onError={() => {
                    setItalianAudioReady(false);
                    setPlayerError(true);
                  }}
                >
                  {(watchResult.kind === "direct" || watchResult.kind === "hls" || watchResult.kind === "dash") && watchResult.film.captions?.map((caption) => (
                    <track
                      key={caption.language + caption.url}
                      kind="subtitles"
                      src={caption.url}
                      srcLang={caption.language}
                      label={caption.label}
                    />
                  ))}
                </video>
              )}

              {!watchLoading && watchResult?.kind === "streamly" && activeStreamlyServer && (
                <iframe
                  key={activeStreamlyServer.url}
                  ref={iframeRef}
                  className="watch-iframe"
                  src={activeStreamlyServer.url}
                  title={watching.title + " — " + activeStreamlyServer.name}
                  allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                  onError={handleStreamlyFrameError}
                />
              )}

              {!watchLoading && (watchResult?.kind === "providers" || watchResult?.kind === "alternative" || !watchResult) && (
                <div className="watch-unavailable">
                  <img className="watch-unavailable-mark brand-logo" src="/icon.svg" alt="ALFAMVIES" />
                  <h2>{watchResult?.kind === "providers" ? "No in-player source available" : watchResult?.kind === "alternative" ? "This title cannot be played right now" : "Preparing stream"}</h2>
                  <p>{watchResult?.message || "ALFAMVIES could not verify a playable source for this title."}</p>
                  {watchResult?.kind === "providers" && watchResult.providers.length > 0 && (
                    <div className="watch-provider-list">{watchResult.providers.map((provider) => <span key={provider.id + provider.type}>{provider.name}</span>)}</div>
                  )}
                  {watchResult?.kind === "providers" && (watchResult.justWatchOffers?.length ?? 0) > 0 && (
                    <JustWatchOffersPanel offers={watchResult.justWatchOffers || []} />
                  )}
                  {watchResult?.kind === "providers" && watchResult.providerPage && <a href={watchResult.providerPage} target="_blank" rel="noreferrer">Find official streaming options ↗</a>}
                </div>
              )}


              {playerError && <div className="watch-playback-error" role="alert">Playback failed, or the source did not provide a verifiable Italian audio track. ALFAMVIES will not play the content in another language.</div>}
              {streamlyIframeError && <div className="watch-playback-error" role="alert">The player did not load. Please try again or check the official streaming options.</div>}
              {!watchLoading && streamlyIframeError && watchResult?.kind === "streamly" && (watchResult.justWatchOffers?.length ?? 0) > 0 && (
                <JustWatchOffersPanel offers={watchResult.justWatchOffers || []} floating />
              )}

              {watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash" ? (
                <div className="watch-source-credit">
                  <span className="watch-live-dot" /> {watchResult.film.licenseName.startsWith("Partner entitlement:") ? "AUTHORISED PARTNER FEED" : "OPEN-LICENSED VIDEO"}
                  {watchResult.film.licenseUrl && <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">Licence</a>}
                  {watchResult.film.pageUrl && <a href={watchResult.film.pageUrl} target="_blank" rel="noreferrer">Source ↗</a>}
                </div>
              ) : null}
              {playerMuted && (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && italianAudioReady && !playerError && (
                <button className="watch-unmute" type="button" onClick={enableSound}>Enable sound</button>
              )}
            </div>
          </section>
        </div>
      )}

    </main>
  );
}
