"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type Hls from "hls.js";

type MediaType = "movie" | "tv";
type Category = "movie" | "series" | "anime" | "cartoon" | "documentary";

type CatalogueItem = {
  id: string;
  source?: "catalogue" | "vimeo" | "jellyfin";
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
};

type OpenFilm = {
  title: string;
  year?: string;
  overview: string;
  videoUrl: string;
  pageUrl: string;
  licenseName: string;
  licenseUrl: string;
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

type YouTubeFilm = {
  videoId: string;
  videoTitle: string;
  channelTitle: string;
  watchUrl: string;
  embedUrl: string;
  license: "Creative Commons";
};

type Provider = { id: number; name: string; logo: string | null; type: string };
type JellyfinEpisode = {
  id: string;
  title: string;
  seasonNumber: number;
  episodeNumber: number;
  overview: string;
  poster: string | null;
};

type WatchResult =
  | { kind: "direct"; film: OpenFilm }
  | { kind: "hls"; film: OpenFilm; playlistUrl: string }
  | { kind: "youtube"; film: YouTubeFilm }
  | { kind: "vimeo"; film: VimeoFilm }
  | { kind: "jellyfin"; title: string; playbackUrl: string; captions: Array<{ language: string; label: string; index?: number; codec: string; external: boolean }> }
  | { kind: "jellyfin-series"; title: string; episodes: JellyfinEpisode[]; message: string }
  | { kind: "providers"; title: string; mediaType?: MediaType; region: string; providerPage: string | null; providers: Provider[]; message: string }
  | { kind: "alternative"; message?: string };

const categoryLabels: Array<{ id: Category; label: string; shelf: string }> = [
  { id: "movie", label: "Movies", shelf: "movies" },
  { id: "series", label: "Series", shelf: "series" },
  { id: "anime", label: "Anime", shelf: "anime" },
  { id: "cartoon", label: "Cartoons", shelf: "cartoons" },
  { id: "documentary", label: "Documentaries", shelf: "documentaries" }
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
        <span className="title-meta">{item.year || "Feature"} <i>•</i> {item.mediaType === "tv" ? "Series" : "Movie"}</span>
      </span>
    </button>
  );
}

export default function Home() {
  const [discovery, setDiscovery] = useState<DiscoveryResponse | null>(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(true);
  const [discoveryError, setDiscoveryError] = useState("");
  const [category, setCategory] = useState<Category>("movie");
  const [query, setQuery] = useState("");
  const [searchItems, setSearchItems] = useState<CatalogueItem[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searched, setSearched] = useState(false);
  const [watching, setWatching] = useState<CatalogueItem | null>(null);
  const [watchResult, setWatchResult] = useState<WatchResult | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [playerMuted, setPlayerMuted] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/discover", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Catalogue discovery could not be loaded.");
        return await response.json() as DiscoveryResponse;
      })
      .then((data) => {
        setDiscovery(data);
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

    try {
      const response = await fetch(
        "/api/search?q=" + encodeURIComponent(value) + "&type=" + selectedCategory,
        { cache: "no-store", signal: controller.signal }
      );
      if (!response.ok) throw new Error("Search request failed.");
      const data = await response.json() as { results?: CatalogueItem[] };
      if (!controller.signal.aborted) setSearchItems(Array.isArray(data.results) ? data.results : []);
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
    const result = watchResult;
    const player = videoRef.current;
    if (!player || result?.kind !== "jellyfin") return;

    let active = true;
    let hls: Hls | null = null;
    player.muted = true;
    setPlayerMuted(true);
    setPlayerError(false);
    player.removeAttribute("src");
    player.load();

    void import("hls.js").then(({ default: HlsModule }) => {
      if (!active) return;
      if (!HlsModule.isSupported()) {
        if (player.canPlayType("application/vnd.apple.mpegurl")) {
          player.src = result.playbackUrl;
          player.load();
          void player.play().catch(() => {
            if (active) setPlayerError(true);
          });
        } else {
          setPlayerError(true);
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
      hls.on(HlsModule.Events.MEDIA_ATTACHED, () => hls?.loadSource(result.playbackUrl));
      hls.on(HlsModule.Events.MANIFEST_PARSED, () => {
        if (active) void player.play().catch(() => setPlayerError(true));
      });
      hls.on(HlsModule.Events.ERROR, (_event, data) => {
        if (data.fatal && active) setPlayerError(true);
      });
      hls.attachMedia(player);
    }).catch(() => {
      if (active) setPlayerError(true);
    });

    return () => {
      active = false;
      hls?.destroy();
      if (hlsRef.current === hls) hlsRef.current = null;
    };
  }, [watchResult]);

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

    const fallbackToDirect = (reason: string) => {
      if (!active) return;
      destroyHls();
      setWatchResult({ kind: "direct", film: result.film });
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
          fallbackToDirect("This browser does not support HLS playback.");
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
          fallbackToDirect("Adaptive stream failed: " + data.details);
        }
      });
      hls.attachMedia(player);
    }).catch(() => fallbackToDirect("The HLS playback engine could not be loaded."));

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
  const shelves = discovery?.shelves || [];

  return (
    <main className="streaming-app">
      <div className="ambient ambient-one" aria-hidden="true" />
      <div className="ambient ambient-two" aria-hidden="true" />

      <header className="site-header">
        <a className="wordmark" href="#" aria-label="ALFAMVIES home">
          <span className="wordmark-symbol">A</span>
          <span>ALFAMVIES<span className="wordmark-period">.</span></span>
        </a>

        <button className="mobile-menu-toggle glass-control" type="button" onClick={() => setMobileMenuOpen((value) => !value)} aria-expanded={mobileMenuOpen} aria-label="Toggle navigation">
          <span /><span /><span />
        </button>

        <nav className={mobileMenuOpen ? "main-nav nav-open" : "main-nav"} aria-label="Main navigation">
          <a className="nav-link active" href="#home" onClick={() => setMobileMenuOpen(false)}>Home</a>
          <a className="nav-link" href="#movies" onClick={() => setMobileMenuOpen(false)}>Movies</a>
          <a className="nav-link" href="#series" onClick={() => setMobileMenuOpen(false)}>Series</a>
          <a className="nav-link" href="#anime" onClick={() => setMobileMenuOpen(false)}>Anime</a>
          <a className="nav-link" href="#cartoons" onClick={() => setMobileMenuOpen(false)}>Cartoons</a>
          <a className="nav-link" href="#documentaries" onClick={() => setMobileMenuOpen(false)}>Documentaries</a>
        </nav>

        <button className="header-search glass-control" type="button" onClick={() => searchRef.current?.focus()} aria-label="Focus search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
          <span>Search titles</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="profile-orb" aria-label="ALFAMVIES profile">A</div>
      </header>

      <section className="hero-feature" id="home">
        <div
          className="hero-backdrop"
          style={featured?.backdrop ? {
            backgroundImage: "linear-gradient(90deg, rgba(6,7,12,.98) 0%, rgba(6,7,12,.84) 36%, rgba(6,7,12,.22) 75%, rgba(6,7,12,.42) 100%), linear-gradient(0deg, #08090d 0%, transparent 36%), url(" + featured.backdrop + ")"
          } : undefined}
        />
        <div className="hero-content">
          <div className="hero-kicker"><span className="live-pulse" /> YOUR NEXT STORY STARTS HERE</div>
          {discoveryLoading && <div className="hero-skeleton"><span /><span /><span /></div>}
          {!discoveryLoading && featured && (
            <>
              <div className="feature-label"><span>FEATURED</span><i /> {featured.mediaType === "tv" ? "SERIES" : "MOVIE"} SPOTLIGHT</div>
              <h1>{featured.title}</h1>
              <div className="feature-meta">
                {featured.year && <span>{featured.year}</span>}
                {featured.rating !== null && <span className="feature-rating">★ {featured.rating.toFixed(1)} / 10</span>}
                <span className="hd-chip">CATALOGUE</span>
              </div>
              <p className="hero-description">{featured.overview}</p>
              <div className="hero-actions">
                <button className="primary-action" type="button" onClick={() => void openTitle(featured)}>
                  <span>↗</span> {featured.directAvailable ? "Play title" : "Watch options"}
                </button>
                <a className="secondary-action glass-control" href="#trending">Explore catalogue <span>↓</span></a>
              </div>
              <p className="hero-note">Catalogue availability is not the same as an in-player streaming licence.</p>
            </>
          )}
          {!discoveryLoading && !featured && (
            <>
              <div className="feature-label"><span>WELCOME TO</span></div>
              <h1>ALFAMVIES</h1>
              <p className="hero-description">Your movies, series, anime and documentaries—brought together in one cinematic library.</p>
              <p className="hero-note">{discoveryError || "Connect a TMDB API token to populate the discovery shelves."}</p>
            </>
          )}
        </div>
        <div className="hero-glass-status glass-surface">
          <span className="status-icon">✦</span>
          <span><strong>One destination</strong><small>Movies, series & more</small></span>
          <i />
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
            placeholder={"Search " + categoryLabel(category).toLowerCase() + ", a director, or a franchise"}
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
              <div className="empty-search"><strong>No matching titles found</strong><span>Try a different spelling or another category.</span></div>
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
              <div><span className="shelf-eyebrow">{shelf.eyebrow}</span><h2>{shelf.title}</h2></div>
              <span className="shelf-count">{shelf.items.length} TITLES <i>↗</i></span>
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

      <footer className="site-footer">
        <a className="wordmark" href="#"><span className="wordmark-symbol">A</span><span>ALFAMVIES<span className="wordmark-period">.</span></span></a>
        <span>DISCOVER STORIES. RESPECT THE RIGHTS.</span>
        <span className="tmdb-attribution"><img className="tmdb-logo" src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg" alt="TMDB" /><span>This product uses the TMDB API but is not endorsed or certified by TMDB. <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">TMDB</a> · <a href="https://www.themoviedb.org/api-terms-of-use" target="_blank" rel="noreferrer">API terms</a></span></span>
        <span>© {new Date().getFullYear()} ALFAMVIES</span>
      </footer>

      {watching && (
        <div className="player-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeWatch(); }}>
          <section className="player-window glass-surface" role="dialog" aria-modal="true" aria-labelledby="player-title">
            <div className="player-topbar">
              <div className="player-brand"><span className="player-brand-mark">A</span><strong>ALFAMVIES</strong><i /> NOW PLAYING</div>
              <button className="player-close glass-control" type="button" onClick={closeWatch} aria-label="Close player">×</button>
            </div>
            <div className="player-titlebar">
              <div><h2 id="player-title">{watching.title}</h2><p>{watching.year || "Selected title"} · {watching.mediaType === "tv" ? "Series" : "Movie"}</p></div>
              {(watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "jellyfin") && <span className="verified-badge"><i /> VERIFIED SOURCE</span>}
            </div>

            {watchLoading && <div className="player-loading"><div className="loading-ring" /><strong>CHECKING PLAYBACK</strong><span>Verifying the available source…</span></div>}

            {!watchLoading && (watchResult?.kind === "direct" || watchResult?.kind === "hls" || watchResult?.kind === "jellyfin") && (
              <div className="player-stage">
                <video
                  ref={videoRef}
                  className="video-element"
                  src={watchResult.kind === "direct" ? watchResult.film.videoUrl : watchResult.kind === "jellyfin" ? watchResult.playbackUrl : undefined}
                  controls
                  playsInline
                  preload="auto"
                  autoPlay
                  muted={playerMuted}
                  onError={() => {
                    if (watchResult.kind === "hls") setWatchResult({ kind: "direct", film: watchResult.film });
                    else setPlayerError(true);
                  }}
                />
                {playerError && <div className="player-error" role="alert">Playback could not start from this source.</div>}
                {playerMuted && !playerError && <button className="sound-toggle glass-control" type="button" onClick={enableSound}>Enable sound</button>}
                {watchResult.kind === "jellyfin"
                  ? <div className="source-caption"><span className="live-pulse" /> JELLYFIN LIBRARY · YOUR CONNECTED SERVER · {watchResult.captions.length} SUBTITLE TRACKS</div>
                  : <div className="source-caption"><span className="live-pulse" /> VERIFIED {watchResult.film.licenseName.toUpperCase()} <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">LICENCE DETAILS ↗</a></div>}
              </div>
            )}

            {!watchLoading && watchResult?.kind === "jellyfin-series" && (
              <div className="unavailable-stage jellyfin-series-stage">
                <div className="unavailable-symbol">▶</div>
                <h3>Choose an episode</h3>
                <p>{watchResult.message}</p>
                {watchResult.episodes.length > 0 && (
                  <div className="jellyfin-episodes">
                    {watchResult.episodes.map((episode) => (
                      <button
                        type="button"
                        className="jellyfin-episode"
                        key={episode.id}
                        onClick={() => void openTitle({
                          id: "jellyfin:" + episode.id,
                          source: "jellyfin",
                          mediaType: "tv",
                          title: "S" + String(episode.seasonNumber).padStart(2, "0") +
                            " E" + String(episode.episodeNumber).padStart(2, "0") + " · " + episode.title,
                          year: watching.year,
                          overview: episode.overview,
                          poster: episode.poster,
                          rating: null,
                          directAvailable: true
                        })}
                      >
                        <span className="jellyfin-episode-number">S{episode.seasonNumber} · E{episode.episodeNumber}</span>
                        <strong>{episode.title}</strong>
                        {episode.overview && <small>{episode.overview}</small>}
                      </button>
                    ))}
                  </div>
                )}
                <div className="source-caption"><span className="live-pulse" /> YOUR JELLYFIN LIBRARY · EPISODES AVAILABLE INSIDE ALFAMVIES</div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "vimeo" && (
              <div className="player-stage">
                <div className="embed-frame"><iframe src={watchResult.film.embedUrl + (watchResult.film.embedUrl.includes("?") ? "&" : "?") + "autoplay=1&muted=1"} title={watchResult.film.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
                <div className="source-caption"><span className="live-pulse" /> CONNECTED PUBLIC VIMEO VIDEO</div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "youtube" && (
              <div className="player-stage">
                <div className="embed-frame"><iframe src={watchResult.film.embedUrl + "&mute=1"} title={watchResult.film.videoTitle} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
                <div className="source-caption"><span className="live-pulse" /> CREATIVE COMMONS VIDEO · {watchResult.film.channelTitle}</div>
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
                {watchResult.providerPage && <a className="official-link" href={watchResult.providerPage} target="_blank" rel="noreferrer">VIEW OFFICIAL OPTIONS <span>↗</span></a>}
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
