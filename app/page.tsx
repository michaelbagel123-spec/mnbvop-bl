"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildStreamlyServers, type StreamlyServer } from "@/lib/streamly-servers";
import type Hls from "hls.js";
import { GenreBrowser } from "@/app/components/genre-browser";
import { PWAInstallButton } from "@/app/components/pwa-install";
import { CollectionManager } from "@/app/components/collection-manager";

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
};

type VimeoFilm = {
  id: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  embedUrl: string;
  source: "vimeo";
};

type Provider = { id: number; name: string; logo: string | null; type: string };
type AudioTrackOption = { id: number; name: string; rawName?: string; language?: string; source: "hls" | "native" | "dash" };
type SubtitleTrackOption = { id: string; name: string; language?: string; source: "hls" | "native"; trackId: number };
type WatchProgress = { item: CatalogueItem; position: number; duration: number; updatedAt: number };
type AuthorizedSourceOption = {
  id: string;
  providerId: string;
  name: string;
  delivery: "file" | "hls" | "dash" | "embed";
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
  mx: "mx", "es-mx": "mx", "es-419": "mx", "latin american spanish": "mx", latam: "mx", latino: "mx",
  al: "sq", alb: "sq", sq: "sq", sqi: "sq", albanian: "sq", shqip: "sq",
  gu: "gu", guj: "gu", gujarati: "gu",
  hi: "hi", hin: "hi", hindi: "hi",
  ml: "ml", mal: "ml", malayalam: "ml",
  pa: "pa", pan: "pa", punjabi: "pa",
  ta: "ta", tam: "ta", tamil: "ta",
  te: "te", tel: "te", telugu: "te",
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

function getPreferredAudioLanguage(): string {
  try {
    return languagePrimary(window.localStorage.getItem("alfamvies:preferred-audio-language") || "it");
  } catch {
    return "it";
  }
}

function audioLanguageQuery(): string {
  return "&audioLanguage=" + encodeURIComponent(getPreferredAudioLanguage());
}

type DubLanguageOption = { code: string; label: string; flag: string; aliases: string[] };

const DUB_LANGUAGE_OPTIONS: DubLanguageOption[] = [
  { code: "it", label: "Italian", flag: "🇮🇹", aliases: ["ita", "italian", "italiano"] },
  { code: "en", label: "English", flag: "🇬🇧", aliases: ["eng", "english"] },
  { code: "de", label: "German", flag: "🇩🇪", aliases: ["deu", "ger", "german", "deutsch"] },
  { code: "fr", label: "French", flag: "🇫🇷", aliases: ["fra", "fre", "french", "français", "francais"] },
  { code: "es", label: "Spanish (Castilian)", flag: "🇪🇸", aliases: ["spa", "spanish", "español", "espanol", "es-es"] },
  { code: "mx", label: "Spanish (Latin America)", flag: "🇲🇽", aliases: ["es-mx", "es-419", "mx", "latin american spanish", "spanish latin america", "latam", "latino"] },
  { code: "sq", label: "Albanian", flag: "🇦🇱", aliases: ["al", "alb", "sqi", "albanian", "shqip"] },
  { code: "gu", label: "Gujarati", flag: "🇮🇳", aliases: ["guj", "gujarati"] },
  { code: "hi", label: "Hindi", flag: "🇮🇳", aliases: ["hin", "hindi"] },
  { code: "ml", label: "Malayalam", flag: "🇮🇳", aliases: ["mal", "malayalam"] },
  { code: "pa", label: "Punjabi", flag: "🇮🇳", aliases: ["pan", "punjabi"] },
  { code: "ta", label: "Tamil", flag: "🇮🇳", aliases: ["tam", "tamil"] },
  { code: "te", label: "Telugu", flag: "🇮🇳", aliases: ["tel", "telugu"] },
  { code: "ru", label: "Russian", flag: "🇷🇺", aliases: ["rus", "russian", "русский"] }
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
  | { kind: "source-options"; title: string; mediaType: "movie" | "tv"; sources: AuthorizedSourceOption[]; message: string }
  | { kind: "direct"; film: OpenFilm; mediaType?: "movie" | "tv"; sourceId?: string }
  | { kind: "hls"; film: OpenFilm; playlistUrl: string; mediaType?: "movie" | "tv"; sourceId?: string }
  | { kind: "dash"; film: OpenFilm; manifestUrl: string; drm?: { system: "widevine"; licenseUrl: string } | null; mediaType?: "movie" | "tv"; sourceId?: string }
  | { kind: "vimeo"; film: VimeoFilm }
  | { kind: "streamly"; title: string; mediaType: "movie" | "tv"; region: string; tmdbId: string; servers: StreamlyServer[]; providerPage: string | null; providers: Provider[]; justWatchOffers?: JustWatchOffer[]; message: string }
  | { kind: "providers"; title: string; mediaType?: MediaType; region: string; providerPage: string | null; providers: Provider[]; justWatchOffers?: JustWatchOffer[]; message: string }
  | { kind: "alternative"; message?: string };

function JustWatchOffersPanel({ offers, floating = false }: { offers: JustWatchOffer[]; floating?: boolean }) {
  return (
    <section className={"watch-justwatch-offers" + (floating ? " is-floating" : "")} aria-label="Official streaming services in Italy">
      <div className="watch-justwatch-heading">
        <strong>Official streaming services in Italy</strong>
        <span>JustWatch · films and series</span>
      </div>
      <div className="watch-justwatch-list">
        {offers.map((offer) => (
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
      <p className="watch-justwatch-note">Opens the provider's own player. ALFAMVIES does not host or relay the video; check Italian audio and subtitle options on that service.</p>
    </section>
  );
}

const categoryLabels: Array<{ id: Category; label: string; shelf: string }> = [
  { id: "all", label: "All", shelf: "all" },
  { id: "movie", label: "Movies", shelf: "movies" },
  { id: "series", label: "Series", shelf: "series" },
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
      <button className={rank ? "title-card ranked-card" : "title-card"} type="button" onClick={() => void openTitle(item)}>
        <span className="poster-wrap">
          {item.poster
            ? <img className="poster-image" src={item.poster} alt="" width={342} height={513} loading="lazy" decoding="async" />
            : <span className="poster-placeholder"><span>✦</span><small>ALFAMVIES</small></span>}
          <span className="poster-shade" />
          <span className="poster-play"><span>↗</span></span>
          {item.directAvailable && <span className="card-source-tag">IN-PLAYER</span>}
          {rank && <span className="rank-number">{rank}</span>}
        </span>
        <span className="title-card-copy">
          <span className="title-row">
            <strong>{item.title}</strong>
            {item.rating !== null && <span className="rating">★ {item.rating.toFixed(1)}</span>}
          </span>
          <span className="title-meta">{item.year || "Feature"} <i>•</i> {item.mediaType === "live" ? "Live" : item.mediaType === "tv" ? "Series" : "Movie"}</span>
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
  openTitle
}: {
  shelf: Shelf;
  number: number;
  openTitle: (item: CatalogueItem) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const isTopTen = shelf.id === "top10";
  const isWide = shelf.id === "current-tv";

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
        <div className="cl-slider-controls">
          <button type="button" onClick={() => scrollTrack(-1)} aria-label={"Scroll " + shelf.title + " left"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
          </button>
          <button type="button" onClick={() => scrollTrack(1)} aria-label={"Scroll " + shelf.title + " right"}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-7-7 7 7-7 7" /></svg>
          </button>
        </div>
      </div>
      <div ref={trackRef} className={"cl-slider-track cl-gutter" + (isTopTen ? " cl-slider-topten" : isWide ? " cl-slider-wide" : "")}>
        {shelf.items.map((item, index) => (
          <button type="button" key={item.id} className={isTopTen ? "cl-topten-card" : isWide ? "cl-wide-card" : "cl-poster-card"} onClick={() => void openTitle(item)} aria-label={"Open " + item.title}>
            {isTopTen ? (
              <>
                <span className="cl-topten-artline">
                  <span className="cl-topten-rank" aria-hidden="true">{index + 1}</span>
                  <span className="cl-topten-poster">
                    {item.poster ? <img src={item.poster} alt="" width={342} height={513} loading="lazy" decoding="async" draggable="false" /> : <span className="cl-art-fallback">ALFA</span>}
                    <span className="cl-card-play" aria-hidden="true">▶</span>
                  </span>
                </span>
                <span className="cl-topten-copy"><strong>{item.title}</strong><small>{item.year || "Feature"}</small></span>
              </>
            ) : isWide ? (
              <>
                <span className="cl-wide-art">
                  {item.backdrop || item.poster ? <img src={item.backdrop || item.poster || ""} alt="" width={640} height={360} loading="lazy" decoding="async" draggable="false" /> : <span className="cl-art-fallback">ALFAMVIES</span>}
                  <span className="cl-card-play" aria-hidden="true">▶</span>
                </span>
                <span className="cl-wide-copy">
                  <strong>{item.title}</strong>
                  <span>{item.rating !== null ? "★ " + item.rating.toFixed(1) + "  ·  " : ""}{item.year || "Feature"} / Series</span>
                </span>
              </>
            ) : (
              <>
                <span className="cl-poster-art">
                  {item.poster ? <img src={item.poster} alt="" width={342} height={513} loading="lazy" decoding="async" draggable="false" /> : <span className="cl-art-fallback">ALFAMVIES</span>}
                  <span className="cl-card-play" aria-hidden="true">▶</span>
                  {typeof item.progressPercent === "number" && (
                    <span className="cl-watch-progress" role="progressbar" aria-label={item.progressPercent + "% watched"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progressPercent}>
                      <i style={{ width: item.progressPercent + "%" }} />
                    </span>
                  )}
                  {item.directAvailable && <span className="cl-source-pill">IN-PLAYER</span>}
                </span>
                <span className="cl-poster-copy">
                  <strong>{item.title}</strong>
                  <small>{item.year || "Feature"} <i>·</i> {item.mediaType === "tv" ? "Series" : "Film"}</small>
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
  const [dubMenuOpen, setDubMenuOpen] = useState(false);
  const [dubAvailability, setDubAvailability] = useState<MyDubListAvailability | null>(null);
  const [dubAvailabilityLoading, setDubAvailabilityLoading] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrackOption[]>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState("off");
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [myList, setMyList] = useState<CatalogueItem[]>([]);
  const [myListReady, setMyListReady] = useState(false);
  const [continueWatching, setContinueWatching] = useState<WatchProgress[]>([]);
  const [progressReady, setProgressReady] = useState(false);
  const [authorizedSources, setAuthorizedSources] = useState<AuthorizedSourceOption[]>([]);
  const [activeAuthorizedSourceId, setActiveAuthorizedSourceId] = useState("");
  const [authorizedSourceMenuOpen, setAuthorizedSourceMenuOpen] = useState(false);
  const [streamlyServerId, setStreamlyServerId] = useState(1);
  const [streamlySeason, setStreamlySeason] = useState(1);
  const [streamlyEpisode, setStreamlyEpisode] = useState(1);
  const [streamlyReachability, setStreamlyReachability] = useState<Record<number, "checking" | "reachable" | "no-response">>({});
  const [streamlyIframeError, setStreamlyIframeError] = useState(false);
  const [streamlyServerMenuOpen, setStreamlyServerMenuOpen] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const searchCacheRef = useRef(new Map<string, SearchCacheEntry>());
  const playerShellRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const dashRef = useRef<DashPlayerHandle | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const lastProgressWriteRef = useRef(0);
  const resumeAppliedRef = useRef("");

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

  const streamlyServers = useMemo(() => {
    if (watchResult?.kind !== "streamly") return [];
    return buildStreamlyServers(watchResult.mediaType, watchResult.tmdbId, streamlySeason, streamlyEpisode);
  }, [watchResult, streamlySeason, streamlyEpisode]);

  const activeStreamlyServer = streamlyServers.find((server) => server.id === streamlyServerId) || streamlyServers[0] || null;

  useEffect(() => {
    if (!discovery?.featuredItems || discovery.featuredItems.length < 2 || watching || searched) return;
    const interval = window.setInterval(() => {
      setFeaturedIndex((current) => (current + 1) % discovery.featuredItems!.length);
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
        setFeaturedIndex(0);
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
    setStreamlyServerMenuOpen(false);
    setWatchResult(null);
    setWatchLoading(false);
    setPlayerError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
  }, [savePlaybackProgress]);

  function toggleMyList(item: CatalogueItem) {
    setMyList((current) => current.some((saved) => saved.id === item.id)
      ? current.filter((saved) => saved.id !== item.id)
      : [item, ...current]);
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
      if (!response.ok) throw new Error("Search request failed.");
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
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setDubMenuOpen(false);
    setDubAvailability(null);
    setDubAvailabilityLoading(false);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    setStreamlyServerMenuOpen(false);
    setStreamlySeason(1);
    setStreamlyEpisode(1);
    setAuthorizedSources([]);
    setActiveAuthorizedSourceId("");
    setAuthorizedSourceMenuOpen(false);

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
      const response = await fetch("/api/watch?id=" + encodeURIComponent(item.id) + episodeQuery + audioLanguageQuery(), {
        cache: "no-store",
        signal: controller.signal
      });
      const result = await response.json() as WatchResult;
      if (!response.ok) throw new Error("Playback lookup failed.");
      if (!controller.signal.aborted) {
        if (result.kind === "source-options") {
          setAuthorizedSources(result.sources);
          setActiveAuthorizedSourceId("");
        } else {
          setAuthorizedSources([]);
          setActiveAuthorizedSourceId(
            result.kind === "direct" || result.kind === "hls" || result.kind === "dash" ? result.sourceId || "" : ""
          );
        }
        setWatchResult(result);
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

  async function selectAuthorizedSource(source: AuthorizedSourceOption) {
    savePlaybackProgress(true);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setAuthorizedSourceMenuOpen(false);
    setActiveAuthorizedSourceId(source.id);
    setWatchLoading(true);
    setPlayerError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    resumeAppliedRef.current = "";

    try {
      const episodeQuery = watching?.mediaType === "tv"
        ? "&season=" + encodeURIComponent(String(streamlySeason)) + "&episode=" + encodeURIComponent(String(streamlyEpisode))
        : "";
      const response = await fetch("/api/watch?id=" + encodeURIComponent(source.id) + episodeQuery + audioLanguageQuery(), {
        cache: "no-store",
        signal: controller.signal
      });
      const result = await response.json() as WatchResult;
      if (!response.ok || result.kind === "source-options") throw new Error("Source resolution failed.");
      if (!controller.signal.aborted) {
        setWatchResult(result);
        if (result.kind === "direct" || result.kind === "hls" || result.kind === "dash") {
          setActiveAuthorizedSourceId(result.sourceId || source.id);
        }
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (!controller.signal.aborted) {
        setPlayerError(true);
        setWatchResult({
          kind: "alternative",
          message: "That authorised source could not be resolved. Choose another configured source."
        });
      }
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
  }

  async function reloadAuthorizedEpisode(season = streamlySeason, episode = streamlyEpisode) {
    const sourceId = activeAuthorizedSourceId ||
      ((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") ? watchResult.sourceId || "" : "");
    if (!sourceId) return;

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setWatchLoading(true);
    setPlayerError(false);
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
        throw new Error("Episode source could not be resolved.");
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

  useEffect(() => {
    if (watchResult?.kind !== "streamly") return;

    setStreamlyServerId(watchResult.servers[0]?.id || 1);
    setStreamlySeason(1);
    setStreamlyEpisode(1);
    
    setStreamlyIframeError(false);
    setStreamlyReachability(Object.fromEntries(watchResult.servers.map((server) => [server.id, "checking" as const])));

    let cancelled = false;
    const probe = async (server: StreamlyServer): Promise<"reachable" | "no-response"> => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 6500);
      try {
        // Opaque cross-origin requests only reveal whether a host answered.
        // They cannot confirm title availability or successful playback.
        await fetch(server.url, {
          method: "HEAD",
          mode: "no-cors",
          cache: "no-store",
          signal: controller.signal
        });
        return "reachable";
      } catch {
        return "no-response";
      } finally {
        window.clearTimeout(timeout);
      }
    };

    void Promise.all(watchResult.servers.map(async (server) => ({
      id: server.id,
      status: await probe(server)
    }))).then((results) => {
      if (cancelled) return;
      setStreamlyReachability(Object.fromEntries(results.map((result) => [result.id, result.status])));
    });

    return () => {
      cancelled = true;
    };
  }, [watchResult]);

  function selectStreamlyServer(serverId: number) {
    setStreamlyServerId(serverId);
    
    setStreamlyIframeError(false);
  }

  function handleStreamlyFrameError() {
    setStreamlyIframeError(true);
    const currentIndex = streamlyServers.findIndex((server) => server.id === activeStreamlyServer?.id);
    const next = streamlyServers.slice(currentIndex + 1).find((server) => streamlyReachability[server.id] !== "no-response");
    if (next) selectStreamlyServer(next.id);
  }

  async function selectAudioLanguageVariant(language: string) {
    const sourceId = activeAuthorizedSourceId ||
      ((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash")
        ? watchResult.sourceId || ""
        : "");
    if (!sourceId.startsWith("stremio:")) return;

    savePlaybackProgress(true);
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setDubMenuOpen(false);
    setWatchLoading(true);
    setPlayerError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack("off");
    resumeAppliedRef.current = "";

    try {
      const episodeQuery = watching?.mediaType === "tv"
        ? "&season=" + encodeURIComponent(String(streamlySeason)) + "&episode=" + encodeURIComponent(String(streamlyEpisode))
        : "";
      const url = "/api/watch?id=" + encodeURIComponent(sourceId) +
        episodeQuery +
        "&audioLanguage=" + encodeURIComponent(language) +
        "&requireAudioLanguage=1";
      const response = await fetch(url, { cache: "no-store", signal: controller.signal });
      const result = await response.json() as WatchResult;
      if (!response.ok || (result.kind !== "direct" && result.kind !== "hls" && result.kind !== "dash")) {
        throw new Error("No matching language stream was returned by this source.");
      }
      if (!controller.signal.aborted) {
        try {
          window.localStorage.setItem("alfamvies:preferred-audio-language", language);
        } catch {
          // The selected stream still works for this session without local storage.
        }
        setWatchResult({ ...result, sourceId: result.sourceId || sourceId });
        setActiveAuthorizedSourceId(result.sourceId || sourceId);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      if (!controller.signal.aborted) setPlayerError(true);
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
  }

  function selectAudioTrack(trackId: number) {
    const selected = audioTracks.find((track) => track.id === trackId);
    if (!selected) return;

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
      window.localStorage.setItem(
        "alfamvies:preferred-audio-language",
        selected.language || selected.name
      );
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

    const observeNativeAudioTracks = (): (() => void) => {
      const nativeTracks = (player as VideoWithNativeAudioTracks).audioTracks;
      if (!nativeTracks) return () => {};

      const syncNativeAudioTracks = () => {
        if (!active) return;
        const options: AudioTrackOption[] = [];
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
        setAudioTracks(options);

        const preferredLanguage = readPreference("alfamvies:preferred-audio-language") || "it";
        if (preferredLanguage) {
          const preferredTrack = options.find((track) =>
            matchesPreferredLanguage([track.language, track.name], preferredLanguage)
          );
          if (preferredTrack) {
            for (let index = 0; index < nativeTracks.length; index += 1) {
              nativeTracks[index].enabled = index === preferredTrack.id;
            }
          }
        }

        let enabledTrack = -1;
        for (let index = 0; index < nativeTracks.length; index += 1) {
          if (nativeTracks[index].enabled) {
            enabledTrack = index;
            break;
          }
        }
        setActiveAudioTrack(enabledTrack);
      };

      const onTrackListChange: EventListener = () => syncNativeAudioTracks();
      nativeTracks.addEventListener("addtrack", onTrackListChange);
      nativeTracks.addEventListener("removetrack", onTrackListChange);
      nativeTracks.addEventListener("change", onTrackListChange);
      player.addEventListener("loadedmetadata", onTrackListChange);
      syncNativeAudioTracks();

      return () => {
        nativeTracks.removeEventListener("addtrack", onTrackListChange);
        nativeTracks.removeEventListener("removetrack", onTrackListChange);
        nativeTracks.removeEventListener("change", onTrackListChange);
        player.removeEventListener("loadedmetadata", onTrackListChange);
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
      void player.play().catch(() => {
        if (active) setPlayerError(true);
      });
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

          const syncDashAudioTracks = () => {
            if (!active) return;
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
            setAudioTracks(options);

            const preferred = readPreference("alfamvies:preferred-audio-language") || "it";
            const preferredTrack = options.find((track) =>
              matchesPreferredLanguage([track.language, track.name], preferred)
            );
            if (preferredTrack?.language) {
              const activeTrack = shakaPlayer.getAudioTracks().find((track) => track.active);
              if (!activeTrack || languagePrimary(activeTrack.language) !== languagePrimary(preferredTrack.language)) {
                const matchingTrack = shakaPlayer.getAudioTracks().find((track) => track.id === preferredTrack.id);
                if (matchingTrack) shakaPlayer.selectAudioTrack(matchingTrack);
              }
            }
            const currentTrack = shakaPlayer.getAudioTracks().find((track) => track.active);
            setActiveAudioTrack(currentTrack?.id ?? -1);
          };

          shakaPlayer.addEventListener("trackschanged", syncDashAudioTracks);
          shakaPlayer.addEventListener("variantchanged", syncDashAudioTracks);
          syncDashAudioTracks();
          detachNativeSubtitleTrackListeners = observeNativeSubtitleTracks();
          void player.play().catch(() => {
            if (active) setPlayerError(true);
          });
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
          void player.play().catch(() => {
            if (active) setPlayerError(true);
          });
        } else {
          failHlsPlayback();
        }
        return;
      }

      hls = new HlsModule({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30
      });
      hlsRef.current = hls;

      const syncAudioTracks = () => {
        if (!active || !hls) return;
        const availableTracks = hls.audioTracks;
        const options = availableTracks.map((track, index) => ({
          id: track.id,
          name: audioTrackLabel(track.name, track.lang, index),
          rawName: track.name || track.lang || "",
          language: track.lang || undefined,
          source: "hls" as const
        }));
        setAudioTracks(options);

        const preferredLanguage = readPreference("alfamvies:preferred-audio-language") || "it";
        if (preferredLanguage) {
          const preferredTrack = options.find((track) =>
            matchesPreferredLanguage([track.language, track.name], preferredLanguage)
          );
          if (preferredTrack && hls.audioTrack !== preferredTrack.id) {
            hls.audioTrack = preferredTrack.id;
          }
        }
        setActiveAudioTrack(hls.audioTrack);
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
      hls.on(HlsModule.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks);
      hls.on(HlsModule.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
        if (active) setActiveAudioTrack(data.id);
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
        if (active) {
          syncAudioTracks();
          syncSubtitleTracks();
          void player.play().catch(() => setPlayerError(true));
        }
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
      if (
        event.key.toLowerCase() === "f" &&
        !event.repeat &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        const target = event.target;
        const editing = target instanceof HTMLElement &&
          target.closest("input, textarea, select, [contenteditable='true']");
        if (!editing) {
          event.preventDefault();
          togglePlayerFullscreen();
        }
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [watching, watchResult, closeWatch]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void searchTitles(query);
  }

  function togglePlayerFullscreen() {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }

    const shell = playerShellRef.current;
    const mediaElement = (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash")
      ? videoRef.current
      : (watchResult?.kind === "vimeo" || watchResult?.kind === "streamly")
        ? iframeRef.current
        : null;
    const target = mediaElement || shell;
    if (!target) return;

    void target.requestFullscreen().catch(() => {
      // Some browsers restrict fullscreen on embedded media. Fall back to the full player shell.
      if (target !== shell && shell) void shell.requestFullscreen().catch(() => undefined);
    });
  }

  function enableSound() {
    const player = videoRef.current;
    if (!player) return;
    player.muted = false;
    setPlayerMuted(false);
    void player.play().catch(() => setPlayerError(true));
  }

  const featured = discovery?.featured || null;
  const featuredItems = discovery?.featuredItems?.length ? discovery.featuredItems : featured ? [featured] : [];
  const activeFeatured = featuredItems[Math.min(featuredIndex, Math.max(0, featuredItems.length - 1))] || featured;
  const shelves = discovery?.shelves || [];
  const continueWatchingItems = continueWatching.map((entry) => ({
    ...entry.item,
    progressPercent: Math.min(100, Math.max(1, Math.round((entry.position / entry.duration) * 100)))
  }));

  const humanDubs = watchResult && (watchResult.kind === "direct" || watchResult.kind === "hls" || watchResult.kind === "dash")
    ? watchResult.film.humanDubs || []
    : [];
  const additionalHumanDubs = humanDubs.filter((dub) =>
    !DUB_LANGUAGE_OPTIONS.some((language) => matchesPreferredLanguage([dub.language], language.code))
  );
  return (
     <main className="streaming-app cl-home" data-search-categories={categoryLabels.map((item) => item.label).join(" ")}>
      <header className="cl-header">
        <div className="cl-header-glass" />
        <div className="cl-header-inner cl-gutter">
          <a className="wordmark" href="#home" aria-label="ALFAMVIES home">
            <span className="wordmark-symbol">A</span>
            <span>ALFAMVIES<span className="wordmark-period">.</span></span>
          </a>
          <nav className="cl-primary-nav" aria-label="Primary">
            <a className="is-active" href="#home">Home</a>
            <a href="#anime">Anime</a>
            <a href="#trending">Discover</a>
            <a href="#my-list">Library</a>
          </nav>
          <div className="cl-header-actions">
            <button className="cl-header-search" type="button" onClick={() => setSearchOpen((open) => !open)} aria-label="Search catalogue">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
              <span>Search</span><kbd>Ctrl K</kbd>
            </button>
            <PWAInstallButton />
            <a className="cl-header-library" href="#my-list" aria-label="Open library" title="Library">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4.75A1.75 1.75 0 0 1 7.75 3h8.5A1.75 1.75 0 0 1 18 4.75V21l-6-3.5L6 21z" /></svg>
              {myList.length > 0 && <span>{myList.length}</span>}
            </a>
            <button className="cl-mobile-menu-button" type="button" onClick={() => setMobileNavOpen((open) => !open)} aria-label="Toggle navigation" aria-expanded={mobileNavOpen}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={mobileNavOpen ? "M6 6l12 12M18 6 6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
            </button>
          </div>
        </div>
        {mobileNavOpen && (
          <nav className="cl-mobile-nav" aria-label="Mobile primary">
            <a href="#home" onClick={() => setMobileNavOpen(false)}>Home</a>
            <a href="#anime" onClick={() => setMobileNavOpen(false)}>Anime</a>
            <a href="#trending" onClick={() => setMobileNavOpen(false)}>Discover</a>
            <a href="#my-list" onClick={() => setMobileNavOpen(false)}>Library</a>
          </nav>
        )}
      </header>

      {searchOpen && (
        <div className="cl-search-panel" role="dialog" aria-label="Search catalogue">
          <form onSubmit={submitSearch}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
            <input ref={searchRef} autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search movies, series and anime" aria-label="Search titles" />
            <select value={category} onChange={(event) => setCategory(event.target.value as Category)} aria-label="Search category">
              {categoryLabels.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
            </select>
            <button type="submit" disabled={!query.trim() || searchLoading}>{searchLoading ? "Searching…" : "Search"}</button>
            <button className="cl-search-close" type="button" onClick={() => setSearchOpen(false)} aria-label="Close search">×</button>
          </form>
        </div>
      )}

      <section className="cl-hero" id="home" aria-roledescription="carousel">
        {activeFeatured?.backdrop ? (
          <img
            key={activeFeatured.id}
            className="cl-hero-background"
            src={activeFeatured.backdrop}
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
            {!discoveryLoading && activeFeatured && (
              <>
                <div className="cl-hero-progress" aria-label="Featured titles">
                  {featuredItems.slice(0, 8).map((item, index) => (
                    <button type="button" key={item.id} className={index === featuredIndex ? "is-active" : ""} onClick={() => setFeaturedIndex(index)} aria-label={"Show " + item.title} aria-current={index === featuredIndex ? "true" : undefined}><span /></button>
                  ))}
                </div>
                <div className="cl-eyebrow cl-hero-eyebrow">
                  <span className="cl-eyebrow-line" />Trending today<span className="cl-eyebrow-slash">/</span><b>No. {String(featuredIndex + 1).padStart(2, "0")}</b>
                </div>
                <h1 key={activeFeatured.id}>{activeFeatured.title}</h1>
                <div className="cl-hero-meta">
                  {activeFeatured.rating !== null && <span className="cl-hero-rating"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.3.9-4.55 4.45 1.08 6.28L12 17.15l-5.63 2.98 1.08-6.28L2.9 9.4l6.3-.9z" /></svg>{activeFeatured.rating.toFixed(1)}</span>}
                  <i /><span>{activeFeatured.year || "Feature"}</span><i /><span>{activeFeatured.mediaType === "tv" ? "Series" : "Film"}</span>
                </div>
                <p className="cl-hero-description">{activeFeatured.overview}</p>
                <div className="cl-hero-actions">
                  <button className="cl-button cl-button-primary" type="button" onClick={() => openTitle(activeFeatured)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg><span>Play</span></button>
                  
                  <button className={myList.some((item) => item.id === activeFeatured.id) ? "cl-button cl-button-icon is-saved" : "cl-button cl-button-icon"} type="button" onClick={() => toggleMyList(activeFeatured)} aria-label="Toggle watchlist" title="Add to library">
                    <svg viewBox="0 0 24 24" aria-hidden="true">{myList.some((item) => item.id === activeFeatured.id) ? <path d="m5 12 4.5 4.5L19 7" /> : <path d="M12 5v14M5 12h14" />}</svg>
                  </button>
                </div>
              </>
            )}
            {!discoveryLoading && !activeFeatured && (
              <><div className="cl-eyebrow cl-hero-eyebrow"><span className="cl-eyebrow-line" />ALFAMVIES</div><h1>Find your next favourite.</h1><p className="cl-hero-description">{discoveryError || "Discover films, series and anime."}</p></>
            )}
          </div>
          {!discoveryLoading && featuredItems.length > 1 && (
            <aside className="cl-up-next">
              <div className="cl-up-next-title"><span>Up next</span><small>FEATURED</small></div>
              {Array.from({ length: Math.min(3, featuredItems.length - 1) }).map((_, index) => {
                const item = featuredItems[(featuredIndex + index + 1) % featuredItems.length];
                return (
                  <button type="button" key={item.id} className="cl-next-card" onClick={() => setFeaturedIndex((featuredIndex + index + 1) % featuredItems.length)}>
                    <span className="cl-next-art">{item.poster || item.backdrop ? <img src={item.poster || item.backdrop || ""} alt="" width={342} height={513} loading="lazy" decoding="async" /> : <span>ALFA</span>}</span>
                    <span className="cl-next-copy"><small>No. {String((featuredIndex + index + 1) % featuredItems.length + 1).padStart(2, "0")}</small><strong>{item.title}</strong><em>{item.year} / {item.mediaType === "tv" ? "Series" : "Film"}</em></span>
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
        {!searched && continueWatchingItems.length > 0 && <BrowseShelf shelf={{ id: "continue-watching", title: "Continue Watching", eyebrow: "PICK UP WHERE YOU LEFT OFF", description: "Your playback progress saved in this browser", items: continueWatchingItems }} number={1} openTitle={openTitle} />}
        {!searched && myList.length > 0 && <BrowseShelf shelf={{ id: "my-list", title: "Your Library", eyebrow: "SAVED FOR LATER", description: "Your personal watchlist", items: myList }} number={continueWatchingItems.length > 0 ? 2 : 1} openTitle={openTitle} />}
        {!searched && myList.length === 0 && <div id="my-list" className="cl-library-anchor" />}
        {!searched && <CollectionManager
          items={myList}
          onRemove={(id) => setMyList((current) => current.filter((item) => item.id !== id))}
          onImportItems={(importedItems) => setMyList((current) => {
            const byId = new Map(current.map((item) => [item.id, item]));
            for (const item of importedItems) {
              if (!byId.has(item.id)) byId.set(item.id, item);
            }
            return [...byId.values()];
          })}
        />}
        {!searched && !discoveryLoading && shelves.map((shelf, index) => <BrowseShelf shelf={shelf} number={index + 1 + (myList.length > 0 ? 1 : 0) + (continueWatchingItems.length > 0 ? 1 : 0)} key={shelf.id} openTitle={openTitle} />)}
        {!searched && !discoveryLoading && !discoveryError && shelves.length === 0 && <div className="cl-gutter cl-no-results"><strong>No discovery shelves are available right now.</strong><span>Try a search above.</span></div>}
        <GenreBrowser openTitle={openTitle} />
      </div>

      <footer className="cl-footer cl-gutter">
        <a className="wordmark" href="#home"><span className="wordmark-symbol">A</span><span>ALFAMVIES<span className="wordmark-period">.</span></span></a>
        <span>DISCOVER YOUR NEXT WATCH.</span>
        <div><a href="/credits">Credits &amp; sources</a><small>© {new Date().getFullYear()} ALFAMVIES</small></div>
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
                  <small>{watching.year || "Feature"} · {watching.mediaType === "tv" ? "Series" : watching.mediaType === "live" ? "Live" : "Movie"}{((watchResult?.kind === "streamly" && watchResult.mediaType === "tv") || ((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && watchResult.mediaType === "tv")) ? " · S" + String(streamlySeason).padStart(2, "0") + " E" + String(streamlyEpisode).padStart(2, "0") : ""}</small>
                </div>
              </div>

              <div className="watch-topbar-actions">
                {(
                  (watchResult?.kind === "streamly" && watchResult.mediaType === "tv") ||
                  ((watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && watchResult.mediaType === "tv")
                ) && (
                  <div className="watch-episode-picker" aria-label="Episode selection">
                    <label>SEASON
                      <input type="number" min="1" max="9999" value={streamlySeason} onChange={(event) => {
                        setStreamlySeason(Math.max(1, Number.parseInt(event.target.value, 10) || 1));
                        setStreamlyIframeError(false);
                      }} />
                    </label>
                    <label>EPISODE
                      <input type="number" min="1" max="9999" value={streamlyEpisode} onChange={(event) => {
                        setStreamlyEpisode(Math.max(1, Number.parseInt(event.target.value, 10) || 1));
                         setStreamlyIframeError(false);
                      }} />
                    </label>
                    {watchResult?.kind !== "streamly" && (
                      <button className="watch-icon-control" type="button" title="Load episode" aria-label="Load episode" onClick={() => {
                        void reloadAuthorizedEpisode(streamlySeason, streamlyEpisode);
                      }}>
                        Load
                      </button>
                    )}
                    <button className="watch-icon-control watch-next-episode" type="button" title="Next episode" aria-label="Next episode" onClick={() => {
                      const nextEpisode = streamlyEpisode + 1;
                      setStreamlyEpisode(nextEpisode);
                      setStreamlyIframeError(false);
                      if (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") {
                        void reloadAuthorizedEpisode(streamlySeason, nextEpisode);
                      }
                    }}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7M3 5v14" /></svg>
                    </button>
                  </div>
                )}
                {authorizedSources.length > 1 && watchResult?.kind !== "source-options" && (
                  <div className="watch-server-control">
                    <button className="watch-icon-control watch-server-trigger" type="button" onClick={() => setAuthorizedSourceMenuOpen((open) => !open)} aria-expanded={authorizedSourceMenuOpen}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/></svg>
                      <span>{authorizedSources.find((source) => source.id === activeAuthorizedSourceId)?.name || "Choose source"}</span>
                      <svg className="watch-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
                    </button>
                    {authorizedSourceMenuOpen && (
                      <div className="watch-server-menu" role="menu" aria-label="Choose an authorised playback source">
                        <div className="watch-menu-heading">CONFIGURED PLAYBACK SOURCES</div>
                        {authorizedSources.map((source) => {
                          const selected = source.id === activeAuthorizedSourceId;
                          const delivery = source.delivery === "hls" ? "HLS stream" : source.delivery === "dash" ? "DASH stream" : source.delivery === "file" ? "Direct video" : "Authorised embed";
                          return (
                            <button className={selected ? "watch-server-option is-active" : "watch-server-option"} type="button" key={source.id} onClick={() => void selectAuthorizedSource(source)} role="menuitemradio" aria-checked={selected}>
                              <span className="watch-server-option-name">{source.name}{selected && <i>SELECTED</i>}</span>
                              <small>{delivery}</small>
                            </button>
                          );
                        })}
                        <p>These sources matched the title through ALFAMVIES&apos; configured playback providers.</p>
                      </div>
                    )}
                  </div>
                )}
                {watchResult?.kind === "streamly" && (
                  <div className="watch-server-control">
                    <button className="watch-icon-control watch-server-trigger" type="button" onClick={() => setStreamlyServerMenuOpen((open) => !open)} aria-expanded={streamlyServerMenuOpen}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M7 7h.01M7 17h.01M11 7h6M11 17h6"/></svg>
                      <span>{activeStreamlyServer?.name || "Servers"}</span>
                      <svg className="watch-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
                    </button>
                    {streamlyServerMenuOpen && (
                      <div className="watch-server-menu" role="menu" aria-label="Choose a playback server">
                        <div className="watch-menu-heading">PLAYBACK SOURCE</div>
                        {streamlyServers.map((server) => {
                          const selected = server.id === activeStreamlyServer?.id;
                          const status = streamlyReachability[server.id] || "checking";
                          return (
                            <button className={selected ? "watch-server-option is-active" : "watch-server-option"} type="button" key={server.id} onClick={() => {
                              selectStreamlyServer(server.id);
                              setStreamlyServerMenuOpen(false);
                            }} role="menuitemradio" aria-checked={selected}>
                              <span className="watch-server-option-name">{server.name}{selected && <i>SELECTED</i>}</span>
                              <small className={status}>{status === "checking" ? "Checking" : status === "reachable" ? "Host responded" : "No network response"}</small>
                            </button>
                          );
                        })}
                        <p>A host response does not verify title access, playback, quality, audio tracks, or distribution rights.</p>
                      </div>
                    )}
                  </div>
                )}
                <div className="watch-dub-control">
                  <button
                    className="watch-icon-control watch-dub-trigger"
                    type="button"
                    onClick={() => setDubMenuOpen((open) => !open)}
                    aria-expanded={dubMenuOpen}
                    aria-haspopup="true"
                    aria-label="Open DUB audio language menu"
                    title="Dub / audio language"
                  >
                    <span>DUB</span>
                    <svg className="watch-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>
                  </button>
                  {dubMenuOpen && (
                    <div className="watch-server-menu watch-dub-menu" role="menu" aria-label="Available audio languages">
                      <div className="watch-menu-heading">DUB / AUDIO LANGUAGE</div>
                      <div className="watch-dub-language-list">
                        {DUB_LANGUAGE_OPTIONS.map((language) => {
                          const declaredDub = humanDubs.find((candidate) =>
                            matchesPreferredLanguage([candidate.language], language.code)
                          );
                          const detectedTrack = audioTracks.find((candidate) => matchesDubLanguage(candidate, language));
                          const verifiedTrack = declaredDub
                            ? audioTracks.find((candidate) => matchesHumanDubRendition(candidate, declaredDub))
                            : undefined;
                          const track = verifiedTrack || detectedTrack;
                          const verifiedHumanDub = Boolean(verifiedTrack);
                          const selected = Boolean(track && track.id === activeAudioTrack);
                          const embeddedProvider = watchResult?.kind === "streamly" || watchResult?.kind === "vimeo";
                          const listedDub = dubAvailability?.languages.find((candidate) => candidate.code === language.code);
                          const listedStatus = listedDub?.confidence === "very-high"
                            ? "MyDubList: very-high confidence report"
                            : listedDub?.confidence === "high"
                              ? "MyDubList: high confidence report"
                              : listedDub?.confidence === "normal"
                                ? "MyDubList: multiple-source report"
                                : listedDub?.confidence === "low"
                                  ? "MyDubList: single-source report"
                                  : listedDub?.confidence === "partial"
                                    ? "MyDubList: partial listing"
                                    : null;
                          const stremioSourceId = (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash")
                            ? activeAuthorizedSourceId || watchResult.sourceId || ""
                            : "";
                          const canResolveLanguageVariant = stremioSourceId.startsWith("stremio:");
                          const status = track
                            ? verifiedHumanDub
                              ? "Supplier-attested human dub"
                              : declaredDub
                                ? "Detected audio track · supplier mapping not matched"
                                : "Detected audio track · dub provenance not verified"
                            : declaredDub
                              ? "Declared, media track missing"
                              : canResolveLanguageVariant
                                ? "Search this source for a separate " + language.label + " stream"
                                : listedStatus
                                  ? listedStatus + " — audio not connected"
                                  : dubAvailabilityLoading
                                    ? "Checking dub listings…"
                                    : watchLoading
                                      ? "Checking…"
                                      : embeddedProvider
                                        ? "Cannot verify"
                                        : "No verified human dub";

                          return (
                            <button
                              className={selected ? "watch-server-option watch-dub-option is-active" : "watch-server-option watch-dub-option"}
                              type="button"
                              key={language.code}
                              onClick={() => {
                                if (track) selectAudioTrack(track.id);
                                else if (canResolveLanguageVariant) void selectAudioLanguageVariant(language.code);
                              }}
                              role="menuitemradio"
                              aria-checked={selected}
                              disabled={!track && !canResolveLanguageVariant}
                            >
                              <span className="watch-server-option-name">
                                <span className="watch-dub-flag" aria-hidden="true">{language.flag}</span>
                                {declaredDub?.label || language.label}
                                {selected && <i>SELECTED</i>}
                              </span>
                              <small className={track ? "watch-dub-status is-available" : "watch-dub-status"}>{status}</small>
                            </button>
                          );
                        })}
                      </div>
                      {dubAvailability && (
                        <p className="watch-dub-note">
                          {dubAvailability.note}{" "}
                          <a href={dubAvailability.sourceUrl} target="_blank" rel="noreferrer">
                            {dubAvailability.attribution}
                          </a>
                        </p>
                      )}
                      {dubAvailabilityLoading && (
                        <p className="watch-dub-note">Checking MyDubList's anime dub-availability database…</p>
                      )}
                      {additionalHumanDubs.length > 0 && (
                        <>
                          <div className="watch-menu-heading">MORE HUMAN DUB LANGUAGES</div>
                          {additionalHumanDubs.map((dub) => {
                            const track = audioTracks.find((candidate) => matchesHumanDubRendition(candidate, dub));
                            const selected = Boolean(track && track.id === activeAudioTrack);
                            return (
                              <button
                                className={selected ? "watch-server-option watch-dub-option is-active" : "watch-server-option watch-dub-option"}
                                type="button"
                                key={dub.language + ":" + dub.renditionName}
                                onClick={() => track && selectAudioTrack(track.id)}
                                role="menuitemradio"
                                aria-checked={selected}
                                disabled={!track}
                              >
                                <span className="watch-server-option-name">
                                  {dub.label}
                                  {selected && <i>SELECTED</i>}
                                </span>
                                <small className={track ? "watch-dub-status is-available" : "watch-dub-status"}>
                                  {track ? "Supplier-attested human dub" : "Declared, media track missing"}
                                </small>
                              </button>
                            );
                          })}
                        </>
                      )}
                      {audioTracks.length === 0 ? (
                        <p className="watch-dub-note">
                          {watchLoading
                            ? "Checking this source for audio languages…"
                            : watchResult?.kind === "streamly" || watchResult?.kind === "vimeo"
                              ? "This embedded provider does not expose its audio-track list to ALFAMVIES. Its own player may provide language controls."
                              : humanDubs.length > 0
                                ? "The supplier declares human-recorded dubs, but the browser did not detect their matching audio tracks in this media."
                                : watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash"
                                  ? "No selectable audio tracks have been detected yet. This does not prove that other dubs exist; ALFAMVIES can only switch tracks exposed by the source."
                                  : "No playable source is connected for this title yet."}
                        </p>
                      ) : humanDubs.length === 0 ? (
                        <p className="watch-dub-note">Audio tracks were detected, but this source has not supplied verified human-recorded dub records for them. MANGO will not present unverified audio as a genuine human dub.</p>
                      ) : (
                        <p className="watch-dub-note">Only supplier-attested, human-recorded dubs matched to an actual media rendition are selectable in MANGO.</p>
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
                <button className="watch-icon-control" type="button" onClick={togglePlayerFullscreen} aria-label="Toggle fullscreen" title="Fullscreen (F)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3"/></svg>
                </button>
                <button className="watch-icon-control watch-close" type="button" onClick={closeWatch} aria-label="Close player" title="Close">×</button>
              </div>
            </header>

            <div className="watch-canvas">
              {watchLoading && (
                <div className="watch-loading">
                  <div className="watch-loading-ring" />
                  <span>PREPARING YOUR STREAM</span>
                </div>
              )}

              {!watchLoading && (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && (
                <video
                  ref={videoRef}
                  className="watch-video"
                  src={watchResult.kind === "direct" ? watchResult.film.videoUrl : undefined}
                  controls
                  playsInline
                  preload="auto"
                  autoPlay
                  muted={playerMuted}
                  onLoadedMetadata={resumePlayback}
                  onTimeUpdate={() => savePlaybackProgress(false)}
                  onPause={() => savePlaybackProgress(true)}
                  onSeeked={() => savePlaybackProgress(true)}
                  onEnded={() => setContinueWatching((current) => current.filter((entry) => entry.item.id !== watching?.id))}
                  onError={() => setPlayerError(true)}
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

              {!watchLoading && watchResult?.kind === "vimeo" && (
                <iframe ref={iframeRef} className="watch-iframe" src={watchResult.film.embedUrl + (watchResult.film.embedUrl.includes("?") ? "&" : "?") + "autoplay=1&muted=1"} title={watchResult.film.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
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
                  onLoad={() => { setStreamlyIframeError(false); }}
                  onError={handleStreamlyFrameError}
                />
              )}

              {!watchLoading && watchResult?.kind === "source-options" && (
                <div className="watch-unavailable">
                  <div className="watch-unavailable-mark">A</div>
                  <h2>Choose a playback source</h2>
                  <p>{watchResult.message}</p>
                  <div className="watch-source-choices">
                    {authorizedSources.map((source) => (
                      <button className="watch-server-option" type="button" key={source.id} onClick={() => void selectAuthorizedSource(source)}>
                        <span className="watch-server-option-name">{source.name}</span>
                        <small>{source.delivery === "hls" ? "HLS stream" : source.delivery === "dash" ? "DASH stream" : source.delivery === "file" ? "Direct video" : "Authorised embed"}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!watchLoading && (watchResult?.kind === "providers" || watchResult?.kind === "alternative" || !watchResult) && (
                <div className="watch-unavailable">
                  <div className="watch-unavailable-mark">A</div>
                  <h2>{watchResult?.kind === "providers" ? "No in-player source available" : watchResult?.kind === "alternative" ? "This title is not playable right now" : "Preparing stream"}</h2>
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

              {!watchLoading && watchResult?.kind === "streamly" && !activeStreamlyServer && (
                <div className="watch-unavailable"><h2>No playback source found</h2><p>No server could be prepared for this title.</p></div>
              )}

              {playerError && <div className="watch-playback-error" role="alert">This stream could not start. Try another source from the server menu.</div>}
              {streamlyIframeError && <div className="watch-playback-error" role="alert">This source did not load. Choose another server.</div>}
              {!watchLoading && streamlyIframeError && watchResult?.kind === "streamly" && (watchResult.justWatchOffers?.length ?? 0) > 0 && (
                <JustWatchOffersPanel offers={watchResult.justWatchOffers || []} floating />
              )}

              {watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash" ? (
                <div className="watch-source-credit">
                  <span className="watch-live-dot" /> {watchResult.film.licenseName.startsWith("Partner entitlement:") ? "AUTHORISED PARTNER FEED" : "OPEN-LICENCE VIDEO"}
                  {watchResult.film.licenseUrl && <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">Licence</a>}
                  {watchResult.film.pageUrl && <a href={watchResult.film.pageUrl} target="_blank" rel="noreferrer">Source ↗</a>}
                </div>
              ) : null}
              {playerMuted && (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "dash") && !playerError && (
                <button className="watch-unmute" type="button" onClick={enableSound}>Enable sound</button>
              )}
            </div>
          </section>
        </div>
      )}

    </main>
  );
}
