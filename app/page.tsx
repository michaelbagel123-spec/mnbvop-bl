"use client";

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react";
import type Hls from "hls.js";

type Category = "movie" | "series" | "anime" | "cartoon";
type MediaType = "movie" | "tv";

type CatalogueItem = {
  id: string;
  source: "open" | "catalogue" | "vimeo";
  mediaType: MediaType;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rating: number | null;
  directAvailable?: boolean;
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
type WatchResult =
  | { kind: "direct"; film: OpenFilm }
  | { kind: "hls"; film: OpenFilm; session: string; playlistUrl: string }
  | { kind: "youtube"; film: YouTubeFilm }
  | { kind: "vimeo"; film: VimeoFilm }
  | { kind: "providers"; title: string; mediaType?: MediaType; region: string; providerPage: string | null; providers: Provider[]; message: string }
  | { kind: "alternative"; message?: string };

const categories: Array<{ id: Category; label: string; description: string }> = [
  { id: "movie", label: "Movies", description: "Feature films and cinema" },
  { id: "series", label: "Series", description: "Television and episodic stories" },
  { id: "anime", label: "Anime", description: "Japanese animation" },
  { id: "cartoon", label: "Cartoons", description: "Animation and family favourites" }
];

const quickSearches: Record<Category, string[]> = {
  movie: ["Spider-Man", "The Dark Knight", "Interstellar", "Classic horror"],
  series: ["Breaking Bad", "The Office", "Planet Earth", "Sherlock"],
  anime: ["Naruto", "One Piece", "Death Note", "Akira"],
  cartoon: ["SpongeBob", "Avatar: The Last Airbender", "Toy Story", "The Simpsons"]
};

function categoryLabel(category: Category): string {
  return categories.find((item) => item.id === category)?.label || "Movies";
}

export default function Home() {
  const [category, setCategory] = useState<Category>("movie");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [watching, setWatching] = useState<CatalogueItem | null>(null);
  const [watchResult, setWatchResult] = useState<WatchResult | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const [hlsError, setHlsError] = useState("");
  const [muted, setMuted] = useState(true);
  const [searchError, setSearchError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  async function search(term: string, selectedCategory: Category = category) {
    const value = term.trim();
    if (!value) {
      searchRef.current?.focus();
      return;
    }
    requestRef.current?.abort();
    requestRef.current = null;
    setQuery(value);
    setCategory(selectedCategory);
    setLoading(true);
    setSearched(true);
    setSearchError("");
    closeWatch();
    try {
      const response = await fetch(
        "/api/search?q=" + encodeURIComponent(value) + "&type=" + selectedCategory,
        { cache: "no-store" }
      );
      if (!response.ok) throw new Error("Catalogue search failed.");
      const data = await response.json() as { results?: CatalogueItem[] };
      setItems(Array.isArray(data.results) ? data.results : []);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setItems([]);
      setSearchError("Search is temporarily unavailable. Please try again.");
    } finally {
      setLoading(false);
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
    setHlsError("");
    setMuted(true);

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
        message: "ALFAMVIES could not verify a playable source for this title just now."
      });
    } finally {
      if (!controller.signal.aborted) setWatchLoading(false);
    }
  }

  function closeWatch() {
    requestRef.current?.abort();
    requestRef.current = null;
    setWatching(null);
    setWatchResult(null);
    setWatchLoading(false);
    setPlayerError(false);
    setHlsError("");
  }

  useEffect(() => {
    if (
      (watchResult?.kind !== "direct" && watchResult?.kind !== "hls") ||
      !videoRef.current
    ) return;

    const player = videoRef.current;
    let active = true;
    let hls: Hls | null = null;
    player.muted = true;
    setMuted(true);
    setPlayerError(false);

    const destroyHls = () => {
      if (hls) {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
        hls = null;
      }
    };

    if (watchResult.kind === "direct") {
      player.load();
      // Muted autoplay is the browser-compatible fallback after the user chose a title.
      void player.play().catch(() => {
        if (active) setPlayerError(true);
      });
      return () => { active = false; destroyHls(); };
    }

    const fallbackToDirect = (reason = "") => {
      if (!active) return;
      if (reason) setHlsError(reason);
      destroyHls();
      setWatchResult({ kind: "direct", film: watchResult.film });
    };

    const playNativeHls = () => {
      player.src = watchResult.playlistUrl;
      player.load();
      void player.play().catch((error) => {
        if (active) {
          setHlsError("Native HLS play() rejected: " + String(error));
          setPlayerError(true);
        }
      });
    };

    // Prefer HLS.js whenever MediaSource is supported (Chromium/Firefox). Some
    // Chromium builds report a non-empty canPlayType for HLS while not completing
    // native HLS segment playback. Safari uses its native HLS implementation.
    void import("hls.js").then(({ default: HlsModule }) => {
      if (!active) return;
      if (!HlsModule.isSupported()) {
        if (player.canPlayType("application/vnd.apple.mpegurl")) {
          playNativeHls();
        } else {
          fallbackToDirect("Neither HLS.js nor native HLS is supported by this browser");
        }
        return;
      }

      hls = new HlsModule({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30,
        debug: false
      });
      hlsRef.current = hls;
      hls.on(HlsModule.Events.MEDIA_ATTACHED, () => hls?.loadSource(watchResult.playlistUrl));
      hls.on(HlsModule.Events.MANIFEST_PARSED, () => {
        if (active) void player.play().catch((error) => setHlsError("HLS.js play() rejected: " + String(error)));
      });
      hls.on(HlsModule.Events.ERROR, (_event, data) => {
        const responseCode = data.response?.code;
        const reason = JSON.stringify({
          type: data.type,
          details: data.details,
          fatal: data.fatal,
          responseCode,
          url: data.frag?.url || data.url || ""
        });
        setHlsError(reason);
        if (data.fatal) fallbackToDirect(reason);
      });
      hls.attachMedia(player);
    }).catch((error) => {
      if (player.canPlayType("application/vnd.apple.mpegurl")) {
        playNativeHls();
      } else {
        fallbackToDirect("HLS.js failed to load: " + String(error));
      }
    });

    return () => {
      active = false;
      destroyHls();
      void fetch(`/api/rivulet/${watchResult.session}`, {
        method: "DELETE",
        keepalive: true
      }).catch(() => undefined);
    };
  }, [watchResult]);

  useEffect(() => {
    if (!watching) return;
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") closeWatch();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [watching]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(query);
  }

  function chooseCategory(next: Category) {
    setCategory(next);
    if (query.trim()) void search(query, next);
  }

  function activateCard(event: KeyboardEvent<HTMLElement>, item: CatalogueItem) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      void openTitle(item);
    }
  }

  function enableSound() {
    const player = videoRef.current;
    if (player) {
      player.muted = false;
      setMuted(false);
      void player.play().catch(() => setPlayerError(true));
    }
  }

  return (
    <main className="app-shell">
      <div className="ambient ambient-red" aria-hidden="true" />
      <div className="ambient ambient-violet" aria-hidden="true" />

      <header className="topbar">
        <a className="brand" href="#" aria-label="ALFAMVIES home">
          <span className="brand-mark">A</span>
          <span className="brand-word">ALFAMVIES<span>.</span></span>
        </a>
        <nav className="category-nav" aria-label="Browse categories">
          {categories.map((entry) => (
            <button
              type="button"
              key={entry.id}
              className={category === entry.id ? "nav-category active" : "nav-category"}
              onClick={() => chooseCategory(entry.id)}
            >
              {entry.label}
            </button>
          ))}
        </nav>
        <div className="topbar-status"><span /> YOUR CINEMA</div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span /> ALL YOUR STORIES. ONE DESTINATION.</div>
          <h1>Find it.<br /><em>Press play.</em></h1>
          <p className="hero-subtitle">
            Search across movies, series, anime and cartoons. Choose a title once;
            ALFAMVIES checks for a verified in-player source automatically.
          </p>
          <form className="searchbar" onSubmit={submitSearch} role="search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" />
            </svg>
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={"Search " + categoryLabel(category).toLowerCase() + "..."}
              aria-label={"Search " + categoryLabel(category)}
            />
            <button type="submit" disabled={!query.trim() || loading}>
              {loading ? <span className="button-spinner" /> : <>SEARCH <span className="button-arrow">↗</span></>}
            </button>
          </form>
          <div className="quick-searches">
            <span>POPULAR SEARCHES</span>
            {quickSearches[category].map((term) => (
              <button type="button" key={term} onClick={() => void search(term)}>{term}</button>
            ))}
          </div>
          <div className="hero-footnote"><span className="secure-dot" /> Playback is checked when you select a title</div>
        </div>

        <div className="hero-art" aria-hidden="true">
          <div className="art-halo" />
          <div className="art-glass-card">
            <div className="art-topline"><span>ALFAMVIES ORIGINAL EXPERIENCE</span><i /></div>
            <div className="art-monogram">A</div>
            <div className="art-bottomline">
              <span>YOUR NEXT STORY</span>
              <strong>STARTS HERE</strong>
            </div>
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
          </div>
          <div className="floating-glass floating-top"><span className="float-icon">✦</span><span>ONE SEARCH<br /><b>ENDLESS STORIES</b></span></div>
          <div className="floating-glass floating-bottom"><span className="pulse-dot" /> ONE-CLICK PLAYBACK</div>
        </div>
      </section>

      <section className="browse-section" id="discover">
        <div className="section-head">
          <div>
            <div className="eyebrow"><span /> BROWSE YOUR WAY</div>
            <h2>{searched ? "Results for " + query : "What are you in the mood for?"}</h2>
            <p>{searched ? categoryLabel(category) + " · Select any title to open its player." : "Choose a category, search a title, then tap it to launch playback."}</p>
          </div>
          {searched && <div className="result-total">{items.length}<span> TITLES</span></div>}
        </div>

        <div className="category-tiles" aria-label="Media categories">
          {categories.map((entry, index) => (
            <button
              type="button"
              key={entry.id}
              className={category === entry.id ? "category-tile selected" : "category-tile"}
              onClick={() => chooseCategory(entry.id)}
            >
              <span className={"tile-art tile-art-" + index}>{["M", "S", "A", "C"][index]}</span>
              <span className="tile-copy"><strong>{entry.label}</strong><small>{entry.description}</small></span>
              <span className="tile-arrow">↗</span>
            </button>
          ))}
        </div>

        {searchError && <div className="notice-error" role="alert">{searchError}</div>}

        {!searched && (
          <div className="welcome-panel">
            <div className="welcome-play">▶</div>
            <div><h3>Your next watch is one search away.</h3><p>Search a title above. Tap its poster or card and ALFAMVIES will immediately check and open the available in-player source.</p></div>
          </div>
        )}

        {loading && (
          <div className="title-grid" aria-label="Loading titles">
            {Array.from({ length: 10 }, (_, index) => <div className="title-skeleton" key={index} />)}
          </div>
        )}

        {!loading && searched && items.length > 0 && (
          <div className="title-grid">
            {items.map((item) => (
              <article
                className="title-card"
                data-media-id={item.id}
                key={item.id}
                role="button"
                tabIndex={0}
                aria-label={"Open " + item.title + " in the ALFAMVIES player"}
                onClick={() => void openTitle(item)}
                onKeyDown={(event) => activateCard(event, item)}
              >
                <div className="poster-wrap">
                  {item.poster
                    ? <img className="poster-image" src={item.poster} alt="" loading="lazy" />
                    : <div className="poster-placeholder"><span>✦</span><small>ALFAMVIES</small></div>}
                  <div className="poster-vignette" />
                  <span className={item.directAvailable ? "availability-tag playable" : "availability-tag"}>
                    {item.directAvailable ? "PLAYABLE SOURCE" : "TAP TO PLAY"}
                  </span>
                  <span className="poster-play"><span>▶</span></span>
                </div>
                <div className="title-card-copy">
                  <div className="title-row">
                    <h3>{item.title}</h3>
                    {item.rating !== null && <span className="rating">★ {item.rating.toFixed(1)}</span>}
                  </div>
                  <p>{item.year || "Title"} <span>·</span> {categoryLabel(category)}</p>
                </div>
              </article>
            ))}
          </div>
        )}

        {!loading && searched && items.length === 0 && (
          <div className="empty-panel">
            <span className="empty-icon">⌕</span>
            <h3>No matching {categoryLabel(category).toLowerCase()} found</h3>
            <p>Try another title or switch category. The catalogue can only show titles returned by its connected sources.</p>
          </div>
        )}
      </section>

      <footer className="footer">
        <a className="brand" href="#"><span className="brand-mark">A</span><span className="brand-word">ALFAMVIES<span>.</span></span></a>
        <p>Find it. Press play. Enjoy the story.</p>
        <span>© {new Date().getFullYear()} ALFAMVIES</span>
      </footer>

      {watching && (
        <div className="player-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeWatch(); }}>
          <section className="player-window" data-hls-error={hlsError} role="dialog" aria-modal="true" aria-labelledby="player-title">
            <div className="player-topbar">
              <div className="player-brand"><span className="player-brand-mark">A</span><span>ALFAMVIES</span><i /> NOW PLAYING</div>
              <button className="player-close" type="button" onClick={closeWatch} aria-label="Close player">×</button>
            </div>
            <div className="player-titlebar">
              <div><h2 id="player-title">{watching.title}</h2><p>{watching.year || "Selected title"} · {categoryLabel(category)}</p></div>
              {watchResult?.kind === "direct" && <span className="verified-badge"><i /> VERIFIED SOURCE</span>}
            </div>

            {watchLoading && (
              <div className="player-stage player-loading">
                <div className="loading-ring" />
                <strong>STARTING YOUR TITLE</strong>
                <span>Checking available playback sources…</span>
              </div>
            )}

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
                  muted={muted}
                  onError={() => {
                    if (watchResult.kind === "hls") {
                      setHlsError("Video element error while loading HLS: " + String(videoRef.current?.error?.code || "unknown"));
                      hlsRef.current?.destroy();
                      hlsRef.current = null;
                      setWatchResult({ kind: "direct", film: watchResult.film });
                    } else {
                      setPlayerError(true);
                    }
                  }}
                />
                {playerError && <div className="player-error" role="alert">Playback could not start from this source.</div>}
                {muted && !playerError && <button className="sound-toggle" type="button" onClick={enableSound}>ENABLE SOUND</button>}
                {watchResult.kind === "hls"
                  ? <div className="source-caption"><span className="pulse-dot" /> VERIFIED OPEN-LICENSE SOURCE · RIVULET HLS TRANSCODE</div>
                  : <div className="source-caption"><span className="pulse-dot" /> VERIFIED {watchResult.film.licenseName.toUpperCase()} <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">LICENSE DETAILS ↗</a></div>}
              </div>
            )}

            {!watchLoading && watchResult?.kind === "vimeo" && (
              <div className="player-stage">
                <div className="embed-frame"><iframe src={watchResult.film.embedUrl + (watchResult.film.embedUrl.includes("?") ? "&" : "?") + "autoplay=1&muted=1"} title={watchResult.film.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></div>
                <div className="source-caption"><span className="pulse-dot" /> CONNECTED PUBLIC VIMEO OTT VIDEO</div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "youtube" && (
              <div className="player-stage">
                <div className="embed-frame"><iframe src={watchResult.film.embedUrl + "&mute=1"} title={watchResult.film.videoTitle} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
                <div className="source-caption"><span className="pulse-dot" /> YOUTUBE CREATIVE COMMONS · {watchResult.film.channelTitle}</div>
              </div>
            )}

            {!watchLoading && watchResult?.kind === "providers" && (
              <div className="unavailable-stage">
                <div className="unavailable-symbol">▧</div>
                <h3>This title isn't playable inside ALFAMVIES yet</h3>
                <p>{watchResult.message}</p>
                {watchResult.providers.length > 0 && (
                  <div className="provider-chips">
                    {watchResult.providers.map((provider) => (
                      <span className="provider-chip" key={provider.id + provider.type}>
                        {provider.logo && <img src={provider.logo} alt="" />}
                        <b>{provider.name}</b><small>{provider.type}</small>
                      </span>
                    ))}
                  </div>
                )}
                {watchResult.providerPage && <a className="official-link" href={watchResult.providerPage} target="_blank" rel="noreferrer">SEE OFFICIAL OPTIONS <span>↗</span></a>}
              </div>
            )}

            {!watchLoading && watchResult?.kind === "alternative" && (
              <div className="unavailable-stage">
                <div className="unavailable-symbol">⌕</div>
                <h3>We couldn't start this title</h3>
                <p>{watchResult.message || "No verified in-player stream is connected for this title."}</p>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
