"use client";

import { FormEvent, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildStreamlyServers, type StreamlyServer } from "@/lib/streamly-servers";
import type Hls from "hls.js";
import { buildAudioTrackOptions, buildNativeAudioTrackOptions, createHlsAudioPreference, matchesAudioTrackPreference, selectNativeAudioTrack } from "@/lib/audio-language";
import { DEFAULT_PLAYER_VOLUME, normalizePlayerVolume, resolvePreferredStreamlyServer } from "@/lib/player-preferences";
import { GenreBrowser } from "@/app/components/genre-browser";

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

type OpenFilm = {
  title: string;
  year?: string;
  overview: string;
  videoUrl: string;
  pageUrl: string;
  licenseName: string;
  licenseUrl: string;
  attribution?: string;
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
type AudioVariant = { language: string; label: string; delivery: "file" | "hls"; url: string; default: boolean };
type AudioTrackOption = {
  id: number | string;
  name: string;
  language?: string;
  source?: "hls" | "native" | "variant";
  active?: boolean;
  url?: string;
  delivery?: "file" | "hls";
};
type NativeAudioTrackList = EventTarget & { length: number; [index: number]: { language?: string; label?: string; enabled: boolean } };
type VideoWithNativeAudioTracks = HTMLVideoElement & { audioTracks?: NativeAudioTrackList };
const PREFERRED_AUDIO_LANGUAGE_KEY = "alfamvies:preferred-audio-language";
const PLAYER_VOLUME_KEY = "alfamvies:preferred-player-volume";
const PREFERRED_STREAMLY_SERVER_KEY = "alfamvies:preferred-streamly-server";
type WatchResult =
  | { kind: "direct"; film: OpenFilm; audioVariants?: AudioVariant[] }
  | { kind: "hls"; film: OpenFilm; playlistUrl: string; audioVariants?: AudioVariant[]; audioMediaService?: boolean; mediaType?: "movie" | "tv"; tmdbId?: string; season?: number; episode?: number }
  | { kind: "vimeo"; film: VimeoFilm }
  | { kind: "streamly"; title: string; mediaType: "movie" | "tv"; region: string; tmdbId: string; season?: number; episode?: number; servers: StreamlyServer[]; providerPage: string | null; providers: Provider[]; message: string }
  | { kind: "providers"; title: string; mediaType?: MediaType; region: string; providerPage: string | null; providers: Provider[]; message: string }
  | { kind: "alternative"; message?: string };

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

function audioVariantOptions(variants?: AudioVariant[]): AudioTrackOption[] {
  return (variants || []).map((variant) => ({
    id: "variant:" + variant.language.toLowerCase(),
    name: variant.label,
    language: variant.language,
    source: "variant",
    url: variant.url,
    delivery: variant.delivery,
    active: variant.default
  }));
}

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


function AlfaBrandLockup() {
  return (
    <>
      <span className="cl-brand-symbol" aria-hidden="true">
        <svg viewBox="0 0 48 48" focusable="false">
          <path d="M24 5.5 43 41h-8.4L24 22.4 13.4 41H5L24 5.5Z" fill="#F4F8FC" />
          <path d="M17.1 30.5h13.8" stroke="#83D1FF" strokeWidth="3.2" strokeLinecap="round" />
          <path d="m22.1 24.8 9.4 5.6-9.4 5.5V24.8Z" fill="#78C9FF" />
          <circle cx="37.5" cy="10.5" r="2.1" fill="#8BD7FF" />
        </svg>
      </span>
      <span className="cl-brand-name"><strong>ALFA</strong><span>MVIES</span><i>.</i></span>
    </>
  );
}

function TitleCard({
  item,
  rank,
  openTitle
}: {
  item: CatalogueItem;
  rank?: number;
  openTitle: (item: CatalogueItem) => void;
}) {
  return (
    <button className={rank ? "title-card ranked-card" : "title-card"} type="button" onClick={() => void openTitle(item)}>
      <span className="poster-wrap">
        {item.poster || item.backdrop
          ? <img className="poster-image" src={item.poster || item.backdrop || ""} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.style.display = "none"; }} />
          : <span className="poster-placeholder"><span>✦</span><small>ALFAMVIES</small></span>}
        <span className="poster-shade" />
        <span className="poster-play"><span>↗</span></span>
        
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
                    {item.poster || item.backdrop ? <img src={item.poster || item.backdrop || ""} alt="" loading="lazy" decoding="async" draggable="false" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span className="cl-art-fallback">ALFA</span>}
                    <span className="cl-card-play" aria-hidden="true">▶</span>
                  </span>
                </span>
                <span className="cl-topten-copy"><strong>{item.title}</strong><small>{item.year || "Feature"}</small></span>
              </>
            ) : isWide ? (
              <>
                <span className="cl-wide-art">
                  {item.backdrop || item.poster ? <img src={item.backdrop || item.poster || ""} alt="" loading="lazy" decoding="async" draggable="false" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span className="cl-art-fallback">ALFAMVIES</span>}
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
                  {item.poster || item.backdrop ? <img src={item.poster || item.backdrop || ""} alt="" loading="lazy" decoding="async" draggable="false" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span className="cl-art-fallback">ALFAMVIES</span>}
                  <span className="cl-card-play" aria-hidden="true">▶</span>
                  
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


const MemoTitleCard = memo(TitleCard);
const MemoBrowseShelf = memo(BrowseShelf);


export default function Home() {
  const [discovery, setDiscovery] = useState<DiscoveryResponse | null>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryError, setDiscoveryError] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [query, setQuery] = useState("");
  const [searchItems, setSearchItems] = useState<CatalogueItem[]>([]);
  const [searchSuggestions, setSearchSuggestions] = useState<CatalogueItem[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchMessage, setSearchMessage] = useState("");
  const [searched, setSearched] = useState(false);
  const [watching, setWatching] = useState<CatalogueItem | null>(null);
  const [watchResult, setWatchResult] = useState<WatchResult | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [playerMuted, setPlayerMuted] = useState(false);
  const [playerVolume, setPlayerVolume] = useState(DEFAULT_PLAYER_VOLUME);
  const [playerNeedsInteraction, setPlayerNeedsInteraction] = useState(false);
  const [audioTracks, setAudioTracks] = useState<AudioTrackOption[]>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number | string>(-1);
  const [audioMenuOpen, setAudioMenuOpen] = useState(false);
  const [playerControlsVisible, setPlayerControlsVisible] = useState(true);
  const [playerFullscreen, setPlayerFullscreen] = useState(false);
  const [playerCssFullscreen, setPlayerCssFullscreen] = useState(false);
  const [subtitleTracks, setSubtitleTracks] = useState<AudioTrackOption[]>([]);
  const [activeSubtitleTrack, setActiveSubtitleTrack] = useState(-1);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [pendingSection, setPendingSection] = useState<"anime" | "trending" | "my-list" | null>(null);
  const [myList, setMyList] = useState<CatalogueItem[]>([]);
  const [myListReady, setMyListReady] = useState(false);
  const [streamlyServerId, setStreamlyServerId] = useState(1);
  const [preferredStreamlyServerId, setPreferredStreamlyServerId] = useState<number | null>(null);
  const [streamlySeason, setStreamlySeason] = useState(1);
  const [streamlyEpisode, setStreamlyEpisode] = useState(1);
  const [streamlyIframeError, setStreamlyIframeError] = useState(false);
  const [streamlyServerMenuOpen, setStreamlyServerMenuOpen] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const searchCacheRef = useRef(new Map<string, SearchCacheEntry>());
  const suggestionCacheRef = useRef(new Map<string, { items: CatalogueItem[]; cachedAt: number }>());
  const playerShellRef = useRef<HTMLDivElement>(null);
  const playerControlsTimerRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const revealPlayerControls = useCallback(() => {
    setPlayerControlsVisible(true);
    if (playerControlsTimerRef.current !== null) {
      window.clearTimeout(playerControlsTimerRef.current);
      playerControlsTimerRef.current = null;
    }
    if (!watching || watchLoading || audioMenuOpen || subtitleMenuOpen || streamlyServerMenuOpen) return;
    playerControlsTimerRef.current = window.setTimeout(() => {
      setPlayerControlsVisible(false);
      playerControlsTimerRef.current = null;
    }, 5000);
  }, [watching, watchLoading, audioMenuOpen, subtitleMenuOpen, streamlyServerMenuOpen]);

  useEffect(() => {
    if (!watching) {
      if (playerControlsTimerRef.current !== null) {
        window.clearTimeout(playerControlsTimerRef.current);
        playerControlsTimerRef.current = null;
      }
      setPlayerControlsVisible(true);
      return;
    }
    revealPlayerControls();
    return () => {
      if (playerControlsTimerRef.current !== null) {
        window.clearTimeout(playerControlsTimerRef.current);
        playerControlsTimerRef.current = null;
      }
    };
  }, [watching, watchResult, revealPlayerControls]);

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

  useEffect(() => {
    const term = query.trim();
    if (!searchOpen || term.length < 2) {
      setSearchSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }

    const cacheKey = category + "|" + normalizeSearchTerm(term);
    const cached = suggestionCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < 60_000) {
      setSearchSuggestions(cached.items);
      setSuggestionsLoading(false);
      return;
    }

    const controller = new AbortController();
    setSearchSuggestions([]);
    const timer = window.setTimeout(() => {
      setSuggestionsLoading(true);
      fetch("/api/search?q=" + encodeURIComponent(term) + "&type=" + category + "&mode=suggest&limit=6", {
        signal: controller.signal
      })
        .then(async (response) => {
          if (!response.ok) throw new Error("Suggestions are unavailable.");
          return await response.json() as { results?: CatalogueItem[] };
        })
        .then((data) => {
          if (!controller.signal.aborted) {
            const items = Array.isArray(data.results) ? data.results.slice(0, 6) : [];
            setSearchSuggestions(items);
            if (items.length > 0) {
              suggestionCacheRef.current.set(cacheKey, { items, cachedAt: Date.now() });
              while (suggestionCacheRef.current.size > 60) {
                const oldestKey = suggestionCacheRef.current.keys().next().value;
                if (!oldestKey) break;
                suggestionCacheRef.current.delete(oldestKey);
              }
            }
          }
        })
        .catch((error) => {
          if (!(error instanceof DOMException && error.name === "AbortError") && !controller.signal.aborted) {
            setSearchSuggestions([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setSuggestionsLoading(false);
        });
    }, 170);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [category, query, searchOpen]);

  const closeWatch = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    setWatching(null);
    setStreamlyServerMenuOpen(false);
    setWatchResult(null);
    setWatchLoading(false);
    setPlayerError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setAudioMenuOpen(false);
    setSubtitleTracks([]);
    setActiveSubtitleTrack(-1);
    setSubtitleMenuOpen(false);
    setPlayerFullscreen(false);
    setPlayerCssFullscreen(false);
  }, []);

  const goHome = useCallback(() => {
    closeWatch();
    setSearched(false);
    setSearchItems([]);
    setSearchError("");
    setSearchMessage("");
    setQuery("");
    setCategory("all");
    setSearchOpen(false);
    setSearchSuggestions([]);
    setMobileNavOpen(false);
    window.history.replaceState(null, "", "/");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [closeWatch]);

  const navigateToSection = useCallback((section: "anime" | "trending" | "my-list") => {
    closeWatch();
    setSearchOpen(false);
    setSearchSuggestions([]);
    setMobileNavOpen(false);
    if (searched) {
      setSearched(false);
      setSearchItems([]);
      setSearchError("");
      setSearchMessage("");
      setQuery("");
      setCategory("all");
      setPendingSection(section);
      return;
    }
    document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [closeWatch, searched]);

  useEffect(() => {
    if (searched || !pendingSection) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(pendingSection)?.scrollIntoView({ behavior: "smooth", block: "start" });
      setPendingSection(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [searched, pendingSection, discovery?.shelves, myList.length]);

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
    setSearchSuggestions([]);
    setSearched(true);
    setSearchError("");
    const cacheKey = selectedCategory + "|" + normalizeSearchTerm(value);
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached && cached.items.length > 0 && Date.now() - cached.cachedAt < 90_000) {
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
        // Do not cache empty searches: a temporary catalogue timeout must not
        // make the same title appear permanently missing for the next 90 seconds.
        if (items.length > 0) {
          searchCacheRef.current.set(cacheKey, { items, message, cachedAt: Date.now() });
          while (searchCacheRef.current.size > 30) {
            const oldestKey = searchCacheRef.current.keys().next().value;
            if (!oldestKey) break;
            searchCacheRef.current.delete(oldestKey);
          }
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

  const openTitle = useCallback(async (
    item: CatalogueItem,
    episodeSelection: { season: number; episode: number } = { season: 1, episode: 1 }
  ) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setWatching(item);
    setWatchResult(null);
    setWatchLoading(true);
    setPlayerFullscreen(false);
    setPlayerCssFullscreen(false);
    setPlayerError(false);
    setPlayerMuted(false);
    setPlayerVolume(readPreferredPlayerVolume());
    setPlayerNeedsInteraction(false);
    setStreamlySeason(Math.max(1, episodeSelection.season));
    setStreamlyEpisode(Math.max(1, episodeSelection.episode));
    setStreamlyIframeError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack(-1);
    setStreamlyServerMenuOpen(false);
    setAudioMenuOpen(false);
    setSubtitleMenuOpen(false);

    try {
      const watchQuery = new URLSearchParams({ id: item.id });
      if (item.mediaType === "tv") {
        watchQuery.set("season", String(Math.max(1, episodeSelection.season)));
        watchQuery.set("episode", String(Math.max(1, episodeSelection.episode)));
      }
      const response = await fetch("/api/watch?" + watchQuery.toString(), {
        cache: "no-store",
        signal: controller.signal
      });
      const result = await response.json() as WatchResult;
      if (!response.ok) throw new Error("Playback lookup failed.");
      if (!controller.signal.aborted) setWatchResult(result);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setWatchResult({
        kind: "alternative",
        message: "ALFAMVIES could not verify an authorised playable source for this title."
      });
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
    }, []);

  useEffect(() => {
    if (watchResult?.kind !== "streamly") return;

    const rememberedServerId = readPreferredStreamlyServerId();
    const savedServerId = watchResult.servers.find((server) => String(server.id) === rememberedServerId)?.id ?? null;
    setPreferredStreamlyServerId(savedServerId);
    setStreamlyServerId(resolvePreferredStreamlyServer(watchResult.servers, rememberedServerId) || 1);
    setStreamlySeason(watchResult.season || 1);
    setStreamlyEpisode(watchResult.episode || 1);
    setStreamlyIframeError(false);
    setStreamlyServerMenuOpen(false);
  }, [watchResult]);

  // Imported TV episodes use the same season/episode controls as external
  // embeds, but each selection resolves to a fresh multi-audio HLS manifest.
  useEffect(() => {
    if (watchResult?.kind !== "hls" || !watchResult.audioMediaService || watchResult.mediaType !== "tv") return;
    setStreamlySeason(watchResult.season || 1);
    setStreamlyEpisode(watchResult.episode || 1);
  }, [watchResult]);

  useEffect(() => {
    if (
      watchResult?.kind !== "hls" ||
      !watchResult.audioMediaService ||
      watchResult.mediaType !== "tv" ||
      !watching
    ) return;

    const requestedSeason = Math.max(1, streamlySeason);
    const requestedEpisode = Math.max(1, streamlyEpisode);
    if ((watchResult.season || 1) === requestedSeason && (watchResult.episode || 1) === requestedEpisode) return;

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setWatchResult(null);
    setWatchLoading(true);
    setPlayerError(false);
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setAudioMenuOpen(false);

    const watchQuery = new URLSearchParams({
      id: watching.id,
      season: String(requestedSeason),
      episode: String(requestedEpisode)
    });
    fetch("/api/watch?" + watchQuery.toString(), {
      cache: "no-store",
      signal: controller.signal
    })
      .then(async (response) => {
        const result = await response.json() as WatchResult;
        if (!response.ok) throw new Error("Episode playback lookup failed.");
        if (!controller.signal.aborted) setWatchResult(result);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setWatchResult({
          kind: "alternative",
          message: "This episode is not available in the connected media library or playback sources."
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) setWatchLoading(false);
      });
  }, [watchResult, watching, streamlySeason, streamlyEpisode]);

  function selectStreamlyServer(serverId: number) {
    if (!streamlyServers.some((server) => server.id === serverId)) return;
    setStreamlyServerId(serverId);
    setPreferredStreamlyServerId(serverId);
    setStreamlyIframeError(false);
    try {
      window.localStorage.setItem(PREFERRED_STREAMLY_SERVER_KEY, String(serverId));
    } catch {
      // The selected server still works for this session when storage is unavailable.
    }
  }

  function handleStreamlyFrameError() {
    const currentIndex = streamlyServers.findIndex((server) => server.id === activeStreamlyServer?.id);
    const nextServer = currentIndex >= 0
      ? streamlyServers[currentIndex + 1]
      : streamlyServers[0];
    if (nextServer) {
      // Try the next candidate on an iframe-level network failure. Providers can
      // still render their own in-frame error pages, which the browser cannot inspect.
      setStreamlyServerId(nextServer.id);
      setStreamlyIframeError(false);
      return;
    }
    setStreamlyIframeError(true);
  }

  function readPreferredStreamlyServerId(): string | null {
    try {
      return window.localStorage.getItem(PREFERRED_STREAMLY_SERVER_KEY);
    } catch {
      return null;
    }
  }

  function readPreferredPlayerVolume(): number {
    try {
      return normalizePlayerVolume(window.localStorage.getItem(PLAYER_VOLUME_KEY));
    } catch {
      return DEFAULT_PLAYER_VOLUME;
    }
  }

  function handleVideoVolumeChange() {
    const player = videoRef.current;
    if (!player) return;
    setPlayerMuted(player.muted);
    setPlayerVolume(player.volume);
    // Never carry a mute/zero-volume choice into the next title.
    if (!player.muted && player.volume > 0) {
      try {
        window.localStorage.setItem(PLAYER_VOLUME_KEY, String(player.volume));
      } catch {
        // Volume remains adjustable for the current title when storage is unavailable.
      }
    }
  }

  function handlePlaybackStartFailure(error: unknown) {
    const errorName = error && typeof error === "object" && "name" in error
      ? String(error.name)
      : "";
    if (errorName === "NotAllowedError") {
      setPlayerNeedsInteraction(true);
      return;
    }
    setPlayerError(true);
  }

  function readPreferredAudioLanguage(): string | null {
    try {
      return window.localStorage.getItem(PREFERRED_AUDIO_LANGUAGE_KEY);
    } catch {
      return null;
    }
  }

  function selectSubtitleTrack(trackId: number) {
    const hls = hlsRef.current;
    const selected = subtitleTracks.find((track) => track.id === trackId);
    const hlsTrack = hls?.allSubtitleTracks.find((track) => track.id === trackId);
    if (!hls || !selected || !hlsTrack) return;

    // subtitleTrack is an index within the currently active subtitle group,
    // while allSubtitleTracks uses manifest-wide track IDs.
    // Record the requested rendition as HLS.js's language preference so it
    // can be restored if the active quality level changes subtitle groups.
    const matchedTrack = hls.setSubtitleOption(hlsTrack);
    const activeGroupIndex = hls.subtitleTracks.findIndex((track) => track.id === trackId);
    if (activeGroupIndex >= 0) {
      hls.subtitleTrack = activeGroupIndex;
      hls.subtitleDisplay = true;
      setActiveSubtitleTrack(hls.subtitleTracks[activeGroupIndex].id);
      setSubtitleMenuOpen(false);
      return;
    }

    // If the track is advertised in the master playlist but its group is not
    // active yet, keep the requested choice visible. HLS.js applies the saved
    // subtitlePreference when the matching group becomes active.
    if (matchedTrack || hls.allSubtitleTracks.some((track) => track.id === trackId)) {
      hls.subtitleDisplay = true;
      setActiveSubtitleTrack(trackId);
      setSubtitleMenuOpen(false);
    }
  }

  function disableSubtitles() {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.subtitleTrack = -1;
    hls.subtitleDisplay = false;
    setActiveSubtitleTrack(-1);
    setSubtitleMenuOpen(false);
  }

  async function selectAudioTrack(trackId: number | string) {
    const selected = audioTracks.find((track) => track.id === trackId);
    if (!selected) return;

    const rememberLanguage = () => {
      try {
        window.localStorage.setItem(
          PREFERRED_AUDIO_LANGUAGE_KEY,
          selected.language || selected.name
        );
      } catch {
        // The selected language still works in the current session.
      }
    };

    if (selected.source === "variant" && selected.url && selected.delivery) {
      const player = videoRef.current;
      if (!player) return;
      const currentSource = watchResult?.kind === "direct"
        ? watchResult.film.videoUrl
        : watchResult?.kind === "hls"
          ? watchResult.playlistUrl
          : "";
      setActiveAudioTrack(selected.id);
      setAudioMenuOpen(false);
      rememberLanguage();
      if (currentSource === selected.url) return;

      const resumeAt = Number.isFinite(player.currentTime) ? player.currentTime : 0;
      const shouldResume = !player.paused && !player.ended;
      const resumePlayback = () => {
        try {
          if (resumeAt > 0 && Number.isFinite(player.duration)) {
            player.currentTime = Math.min(resumeAt, Math.max(0, player.duration - 0.25));
          }
        } catch {
          // Some streams do not permit seeking during metadata initialization.
        }
        if (shouldResume) {
          void player.play().catch(handlePlaybackStartFailure);
        }
      };

      setPlayerError(false);
      if (selected.delivery === "file") {
        hlsRef.current?.destroy();
        hlsRef.current = null;
        player.addEventListener("loadedmetadata", resumePlayback, { once: true });
        player.src = selected.url;
        player.load();
        return;
      }

      try {
        const { default: HlsModule } = await import("hls.js");
        hlsRef.current?.destroy();
        hlsRef.current = null;
        if (HlsModule.isSupported()) {
          const nextHls = new HlsModule({
            enableWorker: true,
            lowLatencyMode: false,
            backBufferLength: 90,
            maxBufferLength: 30,
            audioPreference: createHlsAudioPreference(selected.language || null)
          });
          hlsRef.current = nextHls;
          nextHls.on(HlsModule.Events.MEDIA_ATTACHED, () => nextHls.loadSource(selected.url!));
          nextHls.on(HlsModule.Events.MANIFEST_PARSED, resumePlayback);
          nextHls.on(HlsModule.Events.ERROR, (_event, data) => {
            if (data.fatal) setPlayerError(true);
          });
          nextHls.attachMedia(player);
        } else if (player.canPlayType("application/vnd.apple.mpegurl")) {
          player.addEventListener("loadedmetadata", resumePlayback, { once: true });
          player.src = selected.url;
          player.load();
        } else {
          setPlayerError(true);
        }
      } catch {
        setPlayerError(true);
      }
      return;
    }

    if (selected.source === "native") {
      const switched = selectNativeAudioTrack(videoRef.current as VideoWithNativeAudioTracks | null, Number(trackId));
      if (!switched) return;
      setActiveAudioTrack(trackId);
      setAudioMenuOpen(false);
      rememberLanguage();
      return;
    }

    const hls = hlsRef.current;
    const hlsTrack = hls?.allAudioTracks.find((track) => track.id === Number(trackId));
    if (!hls || !hlsTrack) return;

    // HLS.js changes to the actual language rendition exposed by the manifest.
    hls.setAudioOption(hlsTrack);
    setActiveAudioTrack(trackId);
    setAudioMenuOpen(false);
    rememberLanguage();
  }
  useEffect(() => {
    const result = watchResult;
    const player = videoRef.current;
    if (!player || (result?.kind !== "direct" && result?.kind !== "hls")) return;

    let active = true;
    let hls: Hls | null = null;
    setAudioTracks([]);
    setActiveAudioTrack(-1);
    setSubtitleTracks([]);
    setActiveSubtitleTrack(-1);
    const initialVolume = readPreferredPlayerVolume();
    player.volume = initialVolume;
    player.muted = false;
    setPlayerVolume(initialVolume);
    setPlayerMuted(false);
    setPlayerNeedsInteraction(false);
    setPlayerError(false);

    const destroyHls = () => {
      const current = hlsRef.current || hls;
      if (current) current.destroy();
      if (hlsRef.current === current) hlsRef.current = null;
      hls = null;
    };

    const nativeTrackList = (player as VideoWithNativeAudioTracks).audioTracks;
    const syncNativeAudioTracks = () => {
      if (!active) return;
      const nativeTracks = buildNativeAudioTrackOptions(player as VideoWithNativeAudioTracks)
        .map((track) => ({ ...track, source: "native" as const }));
      const variants = audioVariantOptions(result.audioVariants);
      const options = nativeTracks.length > 1 || variants.length === 0 ? nativeTracks : variants;
      setAudioTracks(options);
      if (options.some((track) => track.source === "variant")) {
        const preferredLanguage = readPreferredAudioLanguage();
        const preferred = preferredLanguage
          ? options.find((track) => matchesAudioTrackPreference(
              { id: Number(track.id), lang: track.language ?? null, name: track.name },
              preferredLanguage
            ))
          : undefined;
        const selected = preferred || options.find((track) => track.active);
        setActiveAudioTrack(selected?.id ?? -1);
        return;
      }
      const preferredLanguage = readPreferredAudioLanguage();
      const preferredTrack = preferredLanguage
        ? options.find((track) => matchesAudioTrackPreference(
            { id: Number(track.id), lang: track.language ?? null, name: track.name },
            preferredLanguage
          ))
        : undefined;
      const currentTrack = options.find((track) => track.active);
      if (preferredTrack && currentTrack?.id !== preferredTrack.id) {
        if (selectNativeAudioTrack(player as VideoWithNativeAudioTracks, Number(preferredTrack.id))) {
          setActiveAudioTrack(preferredTrack.id);
          return;
        }
      }
      setActiveAudioTrack(currentTrack?.id ?? -1);
    };
    const attachNativeAudioListeners = () => {
      player.addEventListener("loadedmetadata", syncNativeAudioTracks);
      player.addEventListener("canplay", syncNativeAudioTracks);
      player.addEventListener("durationchange", syncNativeAudioTracks);
      nativeTrackList?.addEventListener("addtrack", syncNativeAudioTracks);
      nativeTrackList?.addEventListener("change", syncNativeAudioTracks);
      nativeTrackList?.addEventListener("removetrack", syncNativeAudioTracks);
      syncNativeAudioTracks();
    };
    const detachNativeAudioListeners = () => {
      player.removeEventListener("loadedmetadata", syncNativeAudioTracks);
      player.removeEventListener("canplay", syncNativeAudioTracks);
      player.removeEventListener("durationchange", syncNativeAudioTracks);
      nativeTrackList?.removeEventListener("addtrack", syncNativeAudioTracks);
      nativeTrackList?.removeEventListener("change", syncNativeAudioTracks);
      nativeTrackList?.removeEventListener("removetrack", syncNativeAudioTracks);
    };

    if (result.kind === "direct") {
      attachNativeAudioListeners();
      player.load();
      void player.play().catch((error) => {
        if (active) handlePlaybackStartFailure(error);
      });
      return () => {
        active = false;
        detachNativeAudioListeners();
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
          attachNativeAudioListeners();
          player.src = result.playlistUrl;
          player.load();
          void player.play().catch((error) => {
            if (active) handlePlaybackStartFailure(error);
          });
        } else {
          failHlsPlayback();
        }
        return;
      }

      const preferredAudioLanguage = readPreferredAudioLanguage();
      hls = new HlsModule({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30,
        // Let HLS.js pick the saved language while opening, before playback starts.
        audioPreference: createHlsAudioPreference(preferredAudioLanguage)
      });
      hlsRef.current = hls;

      const syncAudioTracks = () => {
        if (!active || !hls) return;
        // Include every audio rendition advertised across all HLS media groups,
        // not only the group attached to the current quality level.
        const availableTracks = hls.allAudioTracks;
        const variants = audioVariantOptions(result.audioVariants);
        const activeHlsTrackId = hls.audioTracks[hls.audioTrack]?.id;
        const hlsOptions = buildAudioTrackOptions(availableTracks)
          .map((track) => ({
            ...track,
            source: "hls" as const,
            active: track.id === activeHlsTrackId
          }));
        const options = hlsOptions.length > 1 || variants.length === 0 ? hlsOptions : variants;
        setAudioTracks(options);
        if (options.some((track) => track.source === "variant")) {
          const preferredLanguage = readPreferredAudioLanguage();
          const preferred = preferredLanguage
            ? options.find((track) => matchesAudioTrackPreference(
                { id: Number(track.id), lang: track.language ?? null, name: track.name },
                preferredLanguage
              ))
            : undefined;
          const selected = preferred || options.find((track) => track.active);
          setActiveAudioTrack(selected?.id ?? -1);
          return;
        }

        const preferredLanguage = readPreferredAudioLanguage();
        if (preferredLanguage) {
          const preferredTrack = availableTracks.find((track) =>
            matchesAudioTrackPreference(track, preferredLanguage)
          );
          const currentTrack = hls.audioTracks[hls.audioTrack];
          if (preferredTrack && currentTrack?.id !== preferredTrack.id) {
            hls.setAudioOption(preferredTrack);
          }
        }
        const currentTrack = hls.audioTracks[hls.audioTrack];
        setActiveAudioTrack(currentTrack?.id ?? -1);
      };

      const syncSubtitleTracks = () => {
        if (!active || !hls) return;
        const options = buildAudioTrackOptions(hls.allSubtitleTracks);
        setSubtitleTracks(options);
        const currentTrack = hls.subtitleTracks[hls.subtitleTrack];
        const availableSubtitleTracks = hls.allSubtitleTracks;
        setActiveSubtitleTrack((previous) =>
          currentTrack?.id ??
          (availableSubtitleTracks.some((track) => track.id === previous) ? previous : -1)
        );
      };

      hls.on(HlsModule.Events.MEDIA_ATTACHED, () => hls?.loadSource(result.playlistUrl));
      hls.on(HlsModule.Events.AUDIO_TRACKS_UPDATED, syncAudioTracks);
      hls.on(HlsModule.Events.AUDIO_TRACK_SWITCHED, (_event, data) => {
        if (active) setActiveAudioTrack(data.id);
      });
      hls.on(HlsModule.Events.SUBTITLE_TRACKS_UPDATED, syncSubtitleTracks);
      hls.on(HlsModule.Events.SUBTITLE_TRACK_SWITCH, (_event, data) => {
        // HLS.js also emits -1 while changing groups or detaching old tracks.
        // Do not clear the viewer's requested language during that transition.
        if (active && data.id >= 0) setActiveSubtitleTrack(data.id);
      });
      hls.on(HlsModule.Events.MANIFEST_PARSED, () => {
        if (active) {
          syncAudioTracks();
          syncSubtitleTracks();
          void player.play().catch((error) => {
            if (active) handlePlaybackStartFailure(error);
          });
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
      destroyHls();
    };
  }, [watchResult]);

  useEffect(() => {
    if (!watching) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [watching]);

  useEffect(() => {
    if (!watching) return;
    const updateFullscreenState = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const fullscreenElement = document.fullscreenElement || doc.webkitFullscreenElement || null;
      const shell = playerShellRef.current;
      const video = videoRef.current as (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean }) | null;
      setPlayerFullscreen(Boolean(fullscreenElement && shell?.contains(fullscreenElement)) || Boolean(video?.webkitDisplayingFullscreen));
    };
    const video = videoRef.current;
    document.addEventListener("fullscreenchange", updateFullscreenState);
    document.addEventListener("webkitfullscreenchange", updateFullscreenState);
    video?.addEventListener("webkitbeginfullscreen", updateFullscreenState);
    video?.addEventListener("webkitendfullscreen", updateFullscreenState);
    updateFullscreenState();
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreenState);
      document.removeEventListener("webkitfullscreenchange", updateFullscreenState);
      video?.removeEventListener("webkitbeginfullscreen", updateFullscreenState);
      video?.removeEventListener("webkitendfullscreen", updateFullscreenState);
    };
  }, [watching, watchResult]);

  useEffect(() => {
    if (!watching) return;
    const handleKey = (event: globalThis.KeyboardEvent) => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const fullscreenElement = document.fullscreenElement || doc.webkitFullscreenElement || null;
      if (event.key === "Escape" && !fullscreenElement && !playerCssFullscreen) {
        closeWatch();
        return;
      }
      if (event.key === "Escape" && playerCssFullscreen) {
        event.preventDefault();
        setPlayerCssFullscreen(false);
        setPlayerFullscreen(false);
        const orientation = window.screen.orientation as ScreenOrientation & { unlock?: () => void };
        orientation?.unlock?.();
        return;
      }
      if (
        (event.code === "KeyF" || event.key.toLowerCase() === "f") &&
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
          void togglePlayerFullscreen();
        }
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [watching, watchResult, closeWatch, playerCssFullscreen]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void searchTitles(query);
  }

  async function togglePlayerFullscreen() {
    const shell = playerShellRef.current;
    if (!shell) return;

    type WebkitDocument = Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    type WebkitElement = HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    type WebkitVideo = HTMLVideoElement & {
      webkitEnterFullscreen?: () => void;
      webkitEnterFullScreen?: () => void;
      webkitExitFullscreen?: () => void;
      webkitDisplayingFullscreen?: boolean;
    };

    const doc = document as WebkitDocument;
    const video = videoRef.current as WebkitVideo | null;
    const frame = iframeRef.current as (HTMLIFrameElement & { webkitRequestFullscreen?: () => Promise<void> | void }) | null;
    const orientation = window.screen.orientation as (ScreenOrientation & {
      lock?: (orientation: "landscape") => Promise<void>;
      unlock?: () => void;
    }) | undefined;
    const fullscreenElement = document.fullscreenElement || doc.webkitFullscreenElement || null;
    const isNativeVideoFullscreen = Boolean(video?.webkitDisplayingFullscreen);
    const isFullscreen = Boolean(fullscreenElement && shell.contains(fullscreenElement)) ||
      isNativeVideoFullscreen || playerCssFullscreen;

    if (isFullscreen) {
      if (playerCssFullscreen) {
        setPlayerCssFullscreen(false);
        setPlayerFullscreen(false);
        orientation?.unlock?.();
        return;
      }
      const exit = document.exitFullscreen?.bind(document) || doc.webkitExitFullscreen?.bind(doc);
      if (exit && fullscreenElement) {
        try {
          await exit();
        } catch {
          setPlayerCssFullscreen(false);
          setPlayerFullscreen(false);
        }
      } else if (isNativeVideoFullscreen) {
        const nativeExit = video?.webkitExitFullscreen || doc.webkitExitFullscreen;
        try {
          nativeExit?.call(video?.webkitExitFullscreen ? video : document);
        } catch {
          // iOS Safari owns native video-fullscreen controls when script exit is unavailable.
        }
      }
      orientation?.unlock?.();
      return;
    }

    type StandardElement = Omit<HTMLElement, "requestFullscreen"> & {
      requestFullscreen?: (options?: FullscreenOptions) => Promise<void>;
    };
    const shellWithStandard = shell as StandardElement;
    const shellWithWebkit = shell as WebkitElement;
    const standardRequest = shellWithStandard.requestFullscreen?.bind(shell);
    const prefixedRequest = shellWithWebkit.webkitRequestFullscreen?.bind(shell);
    const request = standardRequest || prefixedRequest;

    // Fullscreen the player shell so media, Dub and player controls share the real viewport.
    if (request) {
      try {
        if (standardRequest) await standardRequest({ navigationUI: "hide" });
        else await prefixedRequest?.();
        setPlayerCssFullscreen(false);
        setPlayerFullscreen(true);
        revealPlayerControls();
        try {
          await orientation?.lock?.("landscape");
        } catch {
          // iOS Safari and some desktop browsers do not allow scripted rotation.
        }
        return;
      } catch {
        // Continue to native mobile media fullscreen or the CSS viewport fallback.
      }
    }

    // iPhone Safari supports native video fullscreen when arbitrary-element fullscreen is unavailable.
    const enterVideoFullscreen = video?.webkitEnterFullscreen || video?.webkitEnterFullScreen;
    if (video && enterVideoFullscreen) {
      try {
        enterVideoFullscreen.call(video);
        setPlayerFullscreen(true);
        try {
          await orientation?.lock?.("landscape");
        } catch {
          // Native iOS fullscreen controls its own orientation.
        }
        return;
      } catch {
        // Fall through to the in-page fullscreen mode.
      }
    }

    // Some WebViews expose fullscreen on the iframe but not on its container.
    const frameRequest = frame?.requestFullscreen?.bind(frame) || frame?.webkitRequestFullscreen?.bind(frame);
    if (frameRequest) {
      try {
        await frameRequest();
        setPlayerFullscreen(true);
        return;
      } catch {
        // Use the in-page fallback below.
      }
    }

    // Best-effort mobile fallback: use the visual viewport even when the browser
    // does not expose Fullscreen API for arbitrary elements.
    setPlayerCssFullscreen(true);
    setPlayerFullscreen(true);
    revealPlayerControls();
  }

  function enableSound() {
    const player = videoRef.current;
    if (!player) return;
    if (player.volume <= 0) {
      player.volume = readPreferredPlayerVolume() || DEFAULT_PLAYER_VOLUME;
    }
    player.muted = false;
    setPlayerMuted(false);
    setPlayerVolume(player.volume);
    setPlayerNeedsInteraction(false);
    void player.play().then(
      () => setPlayerNeedsInteraction(false),
      handlePlaybackStartFailure
    );
  }

  const featured = discovery?.featured || null;
  const featuredItems = discovery?.featuredItems?.length ? discovery.featuredItems : featured ? [featured] : [];
  const activeFeatured = featuredItems[Math.min(featuredIndex, Math.max(0, featuredItems.length - 1))] || featured;
  const shelves = discovery?.shelves || [];

  return (
     <main className="streaming-app cl-home" data-search-categories={categoryLabels.map((item) => item.label).join(" ")}>
      <header className="cl-header">
        <div className="cl-header-glass" />
        <div className="cl-header-inner cl-gutter">
          <a className="cl-brand" href="/" aria-label="ALFAMVIES home">
            <AlfaBrandLockup />
          </a>
          <nav className="cl-primary-nav" aria-label="Primary">
            <a className="is-active" href="#home" onClick={(event) => { event.preventDefault(); goHome(); }}>Home</a>
            <a href="#anime" onClick={(event) => { event.preventDefault(); navigateToSection("anime"); }}>Anime</a>
            <a href="#trending" onClick={(event) => { event.preventDefault(); navigateToSection("trending"); }}>Discover</a>
            <a href="#my-list" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }}>Library</a>
          </nav>
          <div className="cl-header-actions">
            <button className="cl-header-search" type="button" onClick={() => setSearchOpen((open) => !open)} aria-label="Search catalogue">
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></svg>
              <span>Search</span><kbd>Ctrl K</kbd>
            </button>
            <a className="cl-header-library" href="#my-list" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }} aria-label="Open library" title="Library">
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
            <a href="#home" onClick={(event) => { event.preventDefault(); goHome(); }}>Home</a>
            <a href="#anime" onClick={(event) => { event.preventDefault(); navigateToSection("anime"); }}>Anime</a>
            <a href="#trending" onClick={(event) => { event.preventDefault(); navigateToSection("trending"); }}>Discover</a>
            <a href="#my-list" onClick={(event) => { event.preventDefault(); navigateToSection("my-list"); }}>Library</a>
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
          {query.trim().length >= 2 && (
            <div className="cl-search-suggestions" role="listbox" aria-label="Suggested titles">
              <div className="cl-search-suggestions-heading">
                <span>{suggestionsLoading ? "FINDING TITLES…" : "SUGGESTIONS"}</span>
                <small>{searchSuggestions.length ? "Choose a title" : suggestionsLoading ? " " : "No matching suggestions yet"}</small>
              </div>
              {searchSuggestions.map((suggestion) => (
                <button
                  type="button"
                  className="cl-search-suggestion"
                  key={suggestion.id}
                  role="option"
                  aria-selected="false"
                  onClick={() => void searchTitles(suggestion.title, category)}
                >
                  <span>{suggestion.title}</span>
                  <small>{suggestion.year || "Feature"} · {suggestion.mediaType === "tv" ? "Series" : "Movie"}</small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <section className="cl-hero" id="home" aria-roledescription="carousel">
        <div key={activeFeatured?.id || "empty-feature"} className="cl-hero-background" style={(activeFeatured?.backdrop || activeFeatured?.poster) ? { backgroundImage: "url(" + (activeFeatured.backdrop || activeFeatured.poster) + ")" } : undefined} />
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
                    <span className="cl-next-art">{item.poster || item.backdrop ? <img src={item.poster || item.backdrop || ""} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.style.display = "none"; }} /> : <span>ALFA</span>}</span>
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
            {!searchLoading && searchItems.length > 0 && <div className="title-grid cl-gutter cl-results-grid">{searchItems.map((item) => <MemoTitleCard item={item} key={item.id} openTitle={openTitle} />)}</div>}
            {!searchLoading && searchItems.length === 0 && !searchError && <div className="cl-gutter cl-no-results"><strong>{searchMessage ? "This category is not connected yet" : "No matching titles found"}</strong><span>{searchMessage || "Try another search."}</span></div>}
          </section>
        )}
        {!searched && discoveryLoading && <div className="cl-gutter cl-loading-rows"><div className="loading-shelf"><span /><span /><span /><span /><span /></div><div className="loading-shelf"><span /><span /><span /><span /><span /></div></div>}
        {!searched && !discoveryLoading && discoveryError && <div className="cl-gutter"><div className="catalogue-error" role="alert"><strong>Catalogue temporarily unavailable</strong><p>{discoveryError}</p></div></div>}
        {!searched && myList.length > 0 && <MemoBrowseShelf shelf={{ id: "my-list", title: "Your Library", eyebrow: "SAVED FOR LATER", description: "Your personal watchlist", items: myList }} number={1} openTitle={openTitle} />}
        {!searched && myList.length === 0 && <div id="my-list" className="cl-library-anchor" />}
        {!searched && !discoveryLoading && shelves.map((shelf, index) => <MemoBrowseShelf shelf={shelf} number={index + 1 + (myList.length > 0 ? 1 : 0)} key={shelf.id} openTitle={openTitle} />)}
        {!searched && !discoveryLoading && !discoveryError && shelves.length === 0 && <div className="cl-gutter cl-no-results"><strong>No discovery shelves are available right now.</strong><span>Try a search above.</span></div>}
        <GenreBrowser openTitle={openTitle} />
      </div>

      <footer className="cl-footer cl-gutter">
        <a className="cl-brand" href="#home" onClick={(event) => { event.preventDefault(); goHome(); }}><AlfaBrandLockup /></a>
        <span>DISCOVER YOUR NEXT WATCH.</span>
        <div><a href="/credits">Credits &amp; sources</a><small>© {new Date().getFullYear()} ALFAMVIES</small></div>
      </footer>

      {watching && (
        <div className="watch-player-overlay">
          <section ref={playerShellRef} className={"watch-player-shell " + (playerCssFullscreen ? "player-css-fullscreen " : "") + (playerControlsVisible ? "player-controls-visible" : "player-controls-hidden")} onPointerMove={revealPlayerControls} onPointerDown={revealPlayerControls} onPointerDown={revealPlayerControls} onTouchStart={revealPlayerControls} onFocusCapture={revealPlayerControls} role="dialog" aria-modal="true" aria-labelledby="watch-title">
            <header className="watch-topbar">
              <div className="watch-topbar-left">
                <button className="watch-back" type="button" onClick={goHome} aria-label="Go to home">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5M5.5 9v11h13V9M9.5 20v-6h5v6" /></svg>
                  <span>Home</span>
                </button>
                <span className="watch-topbar-divider" />
                <div className="watch-now-title">
                  <strong id="watch-title">{watching.title}</strong>
                  <small>{watching.year || "Feature"} · {watching.mediaType === "tv" ? "Series" : watching.mediaType === "live" ? "Live" : "Movie"}{((watchResult?.kind === "streamly" && watchResult.mediaType === "tv") || (watchResult?.kind === "hls" && watchResult.audioMediaService && watchResult.mediaType === "tv")) ? " · S" + String(streamlySeason).padStart(2, "0") + " E" + String(streamlyEpisode).padStart(2, "0") : ""}</small>
                </div>
              </div>

              <div className="watch-topbar-actions">
                {((watchResult?.kind === "streamly" && watchResult.mediaType === "tv") || (watchResult?.kind === "hls" && watchResult.audioMediaService && watchResult.mediaType === "tv")) && (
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
                    <button className="watch-icon-control watch-next-episode" type="button" title="Next episode" aria-label="Next episode" onClick={() => {
                      setStreamlyEpisode((current) => current + 1);
                       setStreamlyIframeError(false);
                    }}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7M3 5v14" /></svg>
                    </button>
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
                          const remembered = server.id === preferredStreamlyServerId;
                          return (
                            <button className={selected ? "watch-server-option is-active" : "watch-server-option"} type="button" key={server.id} onClick={() => {
                              selectStreamlyServer(server.id);
                              setStreamlyServerMenuOpen(false);
                            }} role="menuitemradio" aria-checked={selected}>
                              <span className="watch-server-option-name">{server.name}{selected && <i>SELECTED</i>}</span>
                              <small>{selected ? "Playing source" : remembered ? "Saved default" : "Switch server"}</small>
                            </button>
                          );
                        })}
                        <p>ALFAMVIES remembers the server you last chose. A provider may show an error inside its own player; ALFAMVIES cannot inspect a cross-origin frame to confirm the movie is playing.</p>
                      </div>
                    )}
                  </div>
                )}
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

              {!watchLoading && (watchResult?.kind === "direct" || watchResult?.kind === "hls") && (
                <video
                  ref={videoRef}
                  className="watch-video"
                  src={watchResult.kind === "direct" ? watchResult.film.videoUrl : undefined}
                  controls
                  controlsList="nofullscreen"
                  playsInline
                  preload="auto"
                  autoPlay
                  muted={playerMuted}
                  onVolumeChange={handleVideoVolumeChange}
                  onPlay={revealPlayerControls}
                  onError={() => setPlayerError(true)}
                />
              )}

              {!watchLoading && watchResult?.kind === "vimeo" && (
                <iframe ref={iframeRef} className="watch-iframe" src={watchResult.film.embedUrl} title={watchResult.film.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen onLoad={revealPlayerControls} />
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
                  onLoad={() => { setStreamlyIframeError(false); revealPlayerControls(); }}
                  onError={handleStreamlyFrameError}
                />
              )}

              {(watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "vimeo" || watchResult?.kind === "streamly") && (
                <div className="watch-audio-menu-control watch-dub-control" aria-label="Audio language control">
                  <button
                    className="watch-icon-control watch-audio-trigger watch-dub-trigger"
                    type="button"
                    onClick={() => setAudioMenuOpen((open) => !open)}
                    aria-expanded={audioMenuOpen}
                    aria-haspopup="dialog"
                    title="Dub"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4zm13-2a6 6 0 0 1 0 8m2-11a10 10 0 0 1 0 14" /></svg>
                    <span>Dub</span>
                  </button>
                  {audioMenuOpen && (
                    <div className="watch-audio-menu watch-audio-menu-up" role="dialog" aria-label="Dub options">
                      {audioTracks.length > 0 ? audioTracks.map((track) => (
                        <button
                          type="button"
                          className={track.id === activeAudioTrack ? "watch-audio-option is-active" : "watch-audio-option"}
                          key={String(track.id)}
                          aria-pressed={track.id === activeAudioTrack}
                          onClick={() => void selectAudioTrack(track.id)}
                        >
                          <span>{track.name}</span>
                          {track.id === activeAudioTrack && <span aria-hidden="true">✓</span>}
                        </button>
                      )) : (
                        <p role="status">No alternate audio tracks are exposed by this playback source.</p>
                      )}
                    </div>
                  )}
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
                  {watchResult?.kind === "providers" && watchResult.providerPage && <a href={watchResult.providerPage} target="_blank" rel="noreferrer">Find official streaming options ↗</a>}
                </div>
              )}

              {!watchLoading && watchResult?.kind === "streamly" && !activeStreamlyServer && (
                <div className="watch-unavailable"><h2>No playback source found</h2><p>No server could be prepared for this title.</p></div>
              )}

              {playerError && <div className="watch-playback-error" role="alert">This stream could not start. Try another source from the server menu.</div>}
              {streamlyIframeError && <div className="watch-playback-error" role="alert">This source did not load. Choose another server.</div>}

              {watchResult?.kind === "direct" || watchResult?.kind === "hls" ? (
                <div className="watch-source-credit">
                  <span className="watch-live-dot" /> {watchResult.film.licenseName.startsWith("Partner entitlement:") ? "AUTHORISED PARTNER FEED" : watchResult.film.licenseName === "ALFAMVIES Media Library" ? "ALFAMVIES MEDIA LIBRARY" : "OPEN-LICENCE VIDEO"}
                  {watchResult.film.licenseUrl && <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">Licence</a>}
                  {watchResult.film.pageUrl && <a href={watchResult.film.pageUrl} target="_blank" rel="noreferrer">Source ↗</a>}
                </div>
              ) : null}
              {(playerMuted || playerNeedsInteraction) && (watchResult?.kind === "direct" || watchResult?.kind === "hls") && !playerError && (
                <button className="watch-unmute" type="button" onClick={enableSound}>
                  {playerNeedsInteraction ? "Play with sound" : "Enable sound"}
                </button>
              )}
              {(watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "vimeo" || watchResult?.kind === "streamly") && (
                <button
                  className="watch-icon-control watch-bottom-fullscreen"
                  type="button"
                  onClick={() => void togglePlayerFullscreen()}
                  aria-label={playerFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                  title={playerFullscreen ? "Exit fullscreen" : "Fullscreen (F)"}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    {playerFullscreen
                      ? <path d="M9 3v6H3m18 0h-6V3M3 15h6v6m6 0v-6h6" />
                      : <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3" />}
                  </svg>
                </button>
              )}
            </div>
          </section>
        </div>
      )}

    </main>
  );
}
