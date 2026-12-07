"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildStreamlyServers, type StreamlyServer } from "@/lib/streamly-servers";
import type Hls from "hls.js";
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
  directAvailable?: boolean;
};

type Shelf = {
  id: string;
  title: string;
  eyebrow: string;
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
type WatchResult =
  | { kind: "direct"; film: OpenFilm }
  | { kind: "hls"; film: OpenFilm; playlistUrl: string }
  | { kind: "vimeo"; film: VimeoFilm }
  | { kind: "streamly"; title: string; mediaType: "movie" | "tv"; region: string; tmdbId: string; servers: StreamlyServer[]; providerPage: string | null; providers: Provider[]; message: string }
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

function categoryLabel(category: Category) {
  return categoryLabels.find((item) => item.id === category)?.label || "Movies";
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
        {item.poster
          ? <img className="poster-image" src={item.poster} alt="" loading="lazy" />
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
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [streamlyServerId, setStreamlyServerId] = useState(1);
  const [streamlySeason, setStreamlySeason] = useState(1);
  const [streamlyEpisode, setStreamlyEpisode] = useState(1);
  const [streamlyReachability, setStreamlyReachability] = useState<Record<number, "checking" | "reachable" | "no-response">>({});
  const [streamlyIframeLoaded, setStreamlyIframeLoaded] = useState(false);
  const [streamlyIframeError, setStreamlyIframeError] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const requestRef = useRef<AbortController | null>(null);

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
    fetch("/api/discover", { cache: "no-store", signal: controller.signal })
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

  const closeWatch = useCallback(() => {
    requestRef.current?.abort();
    requestRef.current = null;
    setWatching(null);
    setWatchResult(null);
    setWatchLoading(false);
    setPlayerError(false);
  }, []);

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
    setSearched(true);
    setSearchLoading(true);
    setSearchError("");
    setSearchMessage("");

    try {
      const response = await fetch(
        "/api/search?q=" + encodeURIComponent(value) + "&type=" + selectedCategory,
        { cache: "no-store", signal: controller.signal }
      );
      if (!response.ok) throw new Error("Search request failed.");
      const data = await response.json() as { results?: CatalogueItem[]; message?: string };
      if (!controller.signal.aborted) {
        setSearchItems(Array.isArray(data.results) ? data.results : []);
        setSearchMessage(data.message || "");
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
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setWatching(item);
    setWatchResult(null);
    setWatchLoading(true);
    setPlayerError(false);
    setPlayerMuted(true);

    try {
      const response = await fetch("/api/watch?id=" + encodeURIComponent(item.id), {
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
  }

  useEffect(() => {
    if (watchResult?.kind !== "streamly") return;

    setStreamlyServerId(watchResult.servers[0]?.id || 1);
    setStreamlySeason(1);
    setStreamlyEpisode(1);
    setStreamlyIframeLoaded(false);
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
    setStreamlyIframeLoaded(false);
    setStreamlyIframeError(false);
  }

  function goToNextStreamlyServer() {
    if (!streamlyServers.length) return;
    const responding = streamlyServers.filter((server) => streamlyReachability[server.id] !== "no-response");
    const choices = responding.length ? responding : streamlyServers;
    const currentIndex = choices.findIndex((server) => server.id === activeStreamlyServer?.id);
    const next = choices[(currentIndex + 1 + choices.length) % choices.length];
    if (next) selectStreamlyServer(next.id);
  }

  function handleStreamlyFrameError() {
    setStreamlyIframeError(true);
    const currentIndex = streamlyServers.findIndex((server) => server.id === activeStreamlyServer?.id);
    const next = streamlyServers.slice(currentIndex + 1).find((server) => streamlyReachability[server.id] !== "no-response");
    if (next) selectStreamlyServer(next.id);
  }

  useEffect(() => {
    const result = watchResult;
    const player = videoRef.current;
    if (!player || (result?.kind !== "direct" && result?.kind !== "hls")) return;

    let active = true;
    let hls: Hls | null = null;
    player.muted = true;
    setPlayerMuted(true);
    setPlayerError(false);

    const destroyHls = () => {
      if (hls) {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
        hls = null;
      }
    };

    if (result.kind === "direct") {
      player.load();
      void player.play().catch(() => {
        if (active) setPlayerError(true);
      });
      return () => {
        active = false;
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
      hls.on(HlsModule.Events.MEDIA_ATTACHED, () => hls?.loadSource(result.playlistUrl));
      hls.on(HlsModule.Events.MANIFEST_PARSED, () => {
        if (active) void player.play().catch(() => setPlayerError(true));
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
    if (!player) return;
    player.muted = false;
    setPlayerMuted(false);
    void player.play().catch(() => setPlayerError(true));
  }

  const featured = discovery?.featured || null;
  const featuredItems = discovery?.featuredItems?.length ? discovery.featuredItems : featured ? [featured] : [];
  const activeFeatured = featuredItems[Math.min(featuredIndex, Math.max(0, featuredItems.length - 1))] || featured;
  const shelves = discovery?.shelves || [];

  return (
    <main className="streaming-app">
      <div className="ambient ambient-one" aria-hidden="true" />
      <div className="ambient ambient-two" aria-hidden="true" />

      <header className="site-header">
        <a className="wordmark" href="#home" aria-label="ALFAMVIES home">
          <span className="wordmark-symbol">A</span>
          <span>ALFAMVIES<span className="wordmark-period">.</span></span>
        </a>
        <div className="header-actions">
          <button className="header-search glass-control" type="button" onClick={() => {
            searchRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
            searchRef.current?.focus({ preventScroll: true });
          }} aria-label="Focus search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
            <span>Search titles</span>
            <kbd>⌘ K</kbd>
          </button>
        </div>
      </header>

      <section className="hero-feature" id="home">
        <div
          key={activeFeatured?.id || "empty-feature"}
          className="hero-backdrop"
          style={activeFeatured?.backdrop ? {
            backgroundImage: "linear-gradient(90deg, rgba(0,3,8,.96) 0%, rgba(0,5,12,.82) 31%, rgba(0,5,12,.3) 68%, rgba(0,5,12,.14) 100%), linear-gradient(0deg, #02050a 0%, transparent 38%, rgba(0,0,0,.12) 100%), url(" + activeFeatured.backdrop + ")"
          } : undefined}
        />
        <div className="hero-content">
          <div className="hero-kicker"><span className="live-pulse" /> FEATURED <span className="feature-position">{String(Math.min(featuredIndex + 1, featuredItems.length || 1)).padStart(2, "0")} / {String(Math.max(1, featuredItems.length)).padStart(2, "0")}</span></div>
          {discoveryLoading && <div className="hero-skeleton"><span /><span /><span /></div>}
          {!discoveryLoading && activeFeatured && (
            <>
              <div className="feature-label"><span>FEATURED</span><i /> {activeFeatured.mediaType === "tv" ? "TV SERIES" : "MOVIE"}</div>
              <h1 key={activeFeatured.id}>{activeFeatured.title}</h1>
              <div className="feature-meta">
                {activeFeatured.year && <span>{activeFeatured.year}</span>}
                {activeFeatured.rating !== null && <span className="feature-rating">★ {activeFeatured.rating.toFixed(1)} / 10</span>}
                <span className="hd-chip">CATALOGUE</span>
              </div>
              <p className="hero-description" key={activeFeatured.id}>{activeFeatured.overview}</p>
              <div className="hero-actions">
                <button className="primary-action" type="button" onClick={() => void openTitle(activeFeatured)}>
                  <span>↗</span> {activeFeatured.directAvailable ? "Play" : "Watch options"}
                </button>
                <a className="secondary-action glass-control" href="#trending">More like this <span>＋</span></a>
              </div>
              <p className="hero-note">Catalogue availability is not the same as an in-player streaming licence.</p>
              {featuredItems.length > 1 && (
                <div className="hero-pagination" aria-label="Featured titles">
                  <div className="hero-dots">
                    {featuredItems.map((item, index) => (
                      <button
                        type="button"
                        key={item.id}
                        className={index === featuredIndex ? "hero-dot active" : "hero-dot"}
                        onClick={() => setFeaturedIndex(index)}
                        aria-label={"Show featured title " + (index + 1) + ": " + item.title}
                        aria-current={index === featuredIndex ? "true" : undefined}
                      />
                    ))}
                  </div>
                  <div className="hero-arrows">
                    <button type="button" onClick={() => setFeaturedIndex((value) => (value - 1 + featuredItems.length) % featuredItems.length)} aria-label="Previous featured title">‹</button>
                    <button type="button" onClick={() => setFeaturedIndex((value) => (value + 1) % featuredItems.length)} aria-label="Next featured title">›</button>
                  </div>
                </div>
              )}
            </>
          )}
          {!discoveryLoading && !featured && (
            <>
              <div className="feature-label"><span>WELCOME TO</span></div>
              <h1>ALFAMVIES</h1>
              <p className="hero-description">Movies, series and anime worth your time.</p>
              <p className="hero-note">{discoveryError || "Connect a TMDB API token to populate the discovery shelves."}</p>
            </>
          )}
        </div>
        <div className="hero-bottom-fade" />
      </section>

      <section className="search-dock glass-surface" aria-label="Search catalogue">
        <form className="search-form" role="search" onSubmit={submitSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={"Search " + (category === "all" ? "all titles" : categoryLabel(category).toLowerCase()) + ", a director, or a franchise"}
            aria-label="Search movies and series"
          />
          <select value={category} onChange={(event) => setCategory(event.target.value as Category)} aria-label="Search category">
            {categoryLabels.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
          </select>
          <button type="submit" disabled={!query.trim() || searchLoading}>{searchLoading ? "Searching…" : "Search"}</button>
        </form>
      </section>

      <section className="catalogue-area">
        {searchError && <div className="notice-error" role="alert">{searchError}</div>}
        {searched && (
          <section className="shelf search-results" aria-live="polite">
            <div className="shelf-heading">
              <div><span className="shelf-eyebrow">CATALOGUE SEARCH</span><h2>Results for “{query}”</h2></div>
              <button type="button" className="clear-search" onClick={() => { setSearched(false); setSearchItems([]); setQuery(""); }}>Clear results ×</button>
            </div>
            {searchLoading && <div className="loading-shelf"><span /><span /><span /><span /><span /></div>}
            {!searchLoading && searchItems.length > 0 && (
              <div className="title-grid">
                {searchItems.map((item) => <TitleCard item={item} key={item.id} openTitle={openTitle} />)}
              </div>
            )}
            {!searchLoading && searchItems.length === 0 && !searchError && (
              <div className="empty-search"><strong>{searchMessage ? "This category is not connected yet" : "No matching titles found"}</strong><span>{searchMessage || "Try a different spelling or another category."}</span></div>
            )}
          </section>
        )}

        {!searched && discoveryLoading && (
          <div className="discovery-loading">
            <div className="loading-shelf"><span /><span /><span /><span /><span /></div>
            <div className="loading-shelf"><span /><span /><span /><span /><span /></div>
          </div>
        )}

        {!searched && !discoveryLoading && discoveryError && (
          <div className="catalogue-error" role="alert">
            <span className="error-symbol">!</span>
            <div><strong>Catalogue not connected</strong><p>{discoveryError}</p></div>
          </div>
        )}

        {!searched && !discoveryLoading && shelves.map((shelf) => (
          <section className="shelf" id={shelf.id} key={shelf.id}>
            <div className="shelf-heading">
              <div className="shelf-title-group">
                <span className="shelf-index">[{String(shelves.indexOf(shelf) + 1).padStart(2, "0")}]</span>
                <div><span className="shelf-eyebrow">{shelf.eyebrow}</span><h2>{shelf.title}</h2></div>
              </div>
              <a className="shelf-count" href={"#" + shelf.id} aria-label={"Browse " + shelf.title}>{shelf.items.length} TITLES <i>→</i></a>
            </div>
            <div className={shelf.id === "top10" ? "title-grid top-ten-grid" : "title-grid"}>
              {shelf.items.map((item, index) => (
                <TitleCard item={item} rank={shelf.id === "top10" ? index + 1 : undefined} key={item.id} openTitle={openTitle} />
              ))}
            </div>
          </section>
        ))}

        {!searched && !discoveryLoading && !discoveryError && shelves.length === 0 && (
          <div className="catalogue-error"><strong>No discovery shelves are available right now.</strong><p>Check that TMDB is configured and try again.</p></div>
        )}
      </section>

      <GenreBrowser openTitle={openTitle} />

      <footer className="site-footer">
        <a className="wordmark" href="#home"><span className="wordmark-symbol">A</span><span>ALFAMVIES<span className="wordmark-period">.</span></span></a>
        <span>DISCOVER STORIES. RESPECT THE RIGHTS.</span>
        <a className="footer-credits" href="/credits">Credits &amp; sources</a>
        <span>© {new Date().getFullYear()} ALFAMVIES</span>
      </footer>

      <nav className="bottom-dock" aria-label="Main navigation">
        <a className="bottom-dock-item active" href="#home" aria-label="Home">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></svg><span>Home</span>
        </a>
        <a className="bottom-dock-item" href="#movies" aria-label="Movies">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M17 9h4M3 15h4M17 15h4" /></svg><span>Movies</span>
        </a>
        <a className="bottom-dock-item" href="#series" aria-label="TV shows">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="13" rx="2" /><path d="m8 2 4 3 4-3M8 22h8M12 18v4" /></svg><span>Series</span>
        </a>
        <a className="bottom-dock-item" href="#anime" aria-label="Anime">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.7 14.4 8l5.8.6-4.3 4 1.2 5.7L12 15.4l-5.1 2.9 1.2-5.7-4.3-4L9.6 8z" /><path d="M4 20h16" /></svg><span>Anime</span>
        </a>
        <a className="bottom-dock-item" href="#genres" aria-label="Genres">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" /></svg><span>Genres</span>
        </a>
      </nav>

      {watching && (
        <div className="player-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeWatch(); }}>
          <section className="player-window glass-surface" role="dialog" aria-modal="true" aria-labelledby="player-title">
            <div className="player-topbar">
              <div className="player-brand"><span className="player-brand-mark">A</span><strong>ALFAMVIES</strong><i /> NOW PLAYING</div>
              <button className="player-close glass-control" type="button" onClick={closeWatch} aria-label="Close player">×</button>
            </div>
            <div className="player-titlebar">
              <div><h2 id="player-title">{watching.title}</h2><p>{watching.year || "Selected title"} · {watching.mediaType === "tv" ? "Series" : "Movie"}</p></div>
              {(watchResult?.kind === "direct" || watchResult?.kind === "hls") && <span className="verified-badge"><i /> OPEN LICENCE</span>}
              {watchResult?.kind === "streamly" && <span className="external-server-badge"><i /> MULTI-SERVER EMBED</span>}
            </div>

            {watchLoading && <div className="player-loading"><div className="loading-ring" /><strong>CHECKING PLAYBACK</strong><span>Verifying the available source…</span></div>}

            {!watchLoading && (watchResult?.kind === "direct" || watchResult?.kind === "hls") && (
              <div className="player-stage">
                <video
                  ref={videoRef}
                  className="video-element"
                  src={watchResult.kind === "direct" ? watchResult.film.videoUrl : undefined}
                  controls
                  playsInline
                  preload="auto"
                  autoPlay
                  muted={playerMuted}
                  onError={() => {
                    setPlayerError(true);
                  }}
                />
                {playerError && <div className="player-error" role="alert">Playback could not start from this source.</div>}
                {playerMuted && !playerError && <button className="sound-toggle glass-control" type="button" onClick={enableSound}>Enable sound</button>}
                <div className="source-caption">
                  <span className="live-pulse" /> {watchResult.film.licenseName.startsWith("Partner entitlement:") ? "AUTHORISED PARTNER FEED" : "OPEN LICENCE"} · {watchResult.film.licenseName.toUpperCase()}
                  {watchResult.film.licenseUrl && <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">LICENCE DETAILS ↗</a>}
                  {watchResult.film.attribution && <span>BY {watchResult.film.attribution}</span>}
                  <a href={watchResult.film.pageUrl} target="_blank" rel="noreferrer">{watchResult.film.licenseName.startsWith("Partner entitlement:") ? "SUPPLIER RECORD ↗" : "COMMONS SOURCE ↗"}</a>
                </div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "vimeo" && (
              <div className="player-stage">
                <div className="embed-frame"><iframe src={watchResult.film.embedUrl + (watchResult.film.embedUrl.includes("?") ? "&" : "?") + "autoplay=1&muted=1"} title={watchResult.film.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
                <div className="source-caption"><span className="live-pulse" /> CONNECTED PUBLIC VIMEO VIDEO</div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "streamly" && (
              <div className="streamly-player-wrap">
                {watchResult.mediaType === "tv" && (
                  <div className="streamly-episode-controls glass-control">
                    <div className="episode-counter">
                      <span>EPISODE</span>
                      <strong>S{String(streamlySeason).padStart(2, "0")} · E{String(streamlyEpisode).padStart(2, "0")}</strong>
                    </div>
                    <label>Season
                      <input
                        type="number"
                        min="1"
                        max="9999"
                        value={streamlySeason}
                        onChange={(event) => {
                          setStreamlySeason(Math.max(1, Number.parseInt(event.target.value, 10) || 1));
                          setStreamlyIframeLoaded(false);
                          setStreamlyIframeError(false);
                        }}
                      />
                    </label>
                    <label>Episode
                      <input
                        type="number"
                        min="1"
                        max="9999"
                        value={streamlyEpisode}
                        onChange={(event) => {
                          setStreamlyEpisode(Math.max(1, Number.parseInt(event.target.value, 10) || 1));
                          setStreamlyIframeLoaded(false);
                          setStreamlyIframeError(false);
                        }}
                      />
                    </label>
                    <div className="episode-stepper">
                      <button type="button" disabled={streamlyEpisode <= 1} onClick={() => {
                        setStreamlyEpisode((current) => Math.max(1, current - 1));
                        setStreamlyIframeLoaded(false);
                        setStreamlyIframeError(false);
                      }}>‹ Previous</button>
                      <button type="button" onClick={() => {
                        setStreamlyEpisode((current) => current + 1);
                        setStreamlyIframeLoaded(false);
                        setStreamlyIframeError(false);
                      }}>Next ›</button>
                    </div>
                  </div>
                )}

                {activeStreamlyServer ? (
                  <div className="player-stage streamly-stage">
                    <div className="streamly-embed-frame">
                      <iframe
                        key={activeStreamlyServer.url}
                        src={activeStreamlyServer.url}
                        title={watching.title + " — " + activeStreamlyServer.name}
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        onLoad={() => {
                          setStreamlyIframeLoaded(true);
                          setStreamlyIframeError(false);
                        }}
                        onError={handleStreamlyFrameError}
                      />
                    </div>
                    {streamlyIframeError && (
                      <div className="player-error" role="alert">
                        This server did not load. ALFAMVIES tried the next responding server where possible.
                      </div>
                    )}
                    <div className="source-caption">
                      <span className="live-pulse" />
                      EXTERNAL EMBED · {activeStreamlyServer.name.toUpperCase()}
                      <span>{streamlyIframeLoaded ? "FRAME LOADED" : "CONNECTING…"}</span>
                      <a href={activeStreamlyServer.url} target="_blank" rel="noreferrer">OPEN SERVER ↗</a>
                    </div>
                  </div>
                ) : (
                  <div className="unavailable-stage"><h3>No external server could be built for this title.</h3></div>
                )}

                <div className="streamly-server-panel">
                  <div className="streamly-server-heading">
                    <div><span className="shelf-eyebrow">MULTI-SERVER PLAYER</span><h3>Choose a server</h3></div>
                    <button className="streamly-next-server" type="button" onClick={goToNextStreamlyServer}>Next server ↗</button>
                  </div>
                  <div className="streamly-server-grid">
                    {streamlyServers.map((server) => {
                      const selected = server.id === activeStreamlyServer?.id;
                      const status = streamlyReachability[server.id] || "checking";
                      return (
                        <button
                          className={selected ? "streamly-server-button is-selected" : "streamly-server-button"}
                          type="button"
                          key={server.id}
                          onClick={() => selectStreamlyServer(server.id)}
                          aria-pressed={selected}
                        >
                          <span className="streamly-server-name"><b>{server.name}</b>{selected && <i>SELECTED</i>}</span>
                          <span className={"streamly-server-status " + status}>
                            {status === "checking" ? "CHECKING" : status === "reachable" ? "HOST RESPONDS" : "NO RESPONSE"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="streamly-server-note">{watchResult.message} A responding host does not confirm that the selected title exists there or that playback will succeed.</p>
                  {watchResult.providerPage && <a className="official-link streamly-official-link" href={watchResult.providerPage} target="_blank" rel="noreferrer">CHECK OFFICIAL STREAMING OPTIONS <span>↗</span></a>}
                  {watchResult.providers.length > 0 && (
                    <div className="provider-chips">
                      {watchResult.providers.map((provider) => <span className="provider-chip" key={provider.id + provider.type}>
                        {provider.logo && <img src={provider.logo} alt="" />}
                        <b>{provider.name}</b><small>{provider.type}</small>
                      </span>)}
                    </div>
                  )}
                </div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "providers" && (
              <div className="unavailable-stage">
                <div className="unavailable-symbol">▧</div>
                <h3>This title is in the catalogue, but not playable inside ALFAMVIES</h3>
                <p>{watchResult.message}</p>
                {watchResult.providers.length > 0 && <div className="provider-chips">
                  {watchResult.providers.map((provider) => <span className="provider-chip" key={provider.id + provider.type}>
                    {provider.logo && <img src={provider.logo} alt="" />}
                    <b>{provider.name}</b><small>{provider.type}</small>
                  </span>)}
                </div>}
                {watchResult.providerPage && <a className="official-link" href={watchResult.providerPage} target="_blank" rel="noreferrer">FIND WHERE TO STREAM <span>↗</span></a>}
              </div>
            )}

            {!watchLoading && watchResult?.kind === "alternative" && (
              <div className="unavailable-stage">
                <div className="unavailable-symbol">⌕</div>
                <h3>No verified in-player stream is connected</h3>
                <p>{watchResult.message || "This title has no authorised playback source in ALFAMVIES yet."}</p>
              </div>
            )}

            {!watchLoading && !watchResult && <div className="player-loading"><div className="loading-ring" /><strong>LOADING</strong></div>}
          </section>
        </div>
      )}
    </main>
  );
}
