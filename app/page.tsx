"use client";

import { FormEvent, useEffect, useRef, useState } from "react";

type Movie = {
  id: string;
  source: "open" | "catalogue" | "vimeo";
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rating: number | null;
  directAvailable?: boolean;
};

type VimeoFilm = { id: string; title: string; year: string; overview: string; poster: string | null; embedUrl: string; source: "vimeo" };

type OpenFilm = {
  title: string;
  year?: string;
  overview: string;
  videoUrl: string;
  pageUrl: string;
  licenseName: string;
  licenseUrl: string;
};

type YouTubeFilm = {
  videoId: string;
  videoTitle: string;
  channelTitle: string;
  watchUrl: string;
  embedUrl: string;
  license: "Creative Commons";
};

type WatchResult =
  | { kind: "direct"; film: OpenFilm }
  | { kind: "youtube"; film: YouTubeFilm }
  | { kind: "vimeo"; film: VimeoFilm }
  | { kind: "providers"; title: string; region: string; providerPage: string | null; providers: Array<{ id: number; name: string; logo: string | null; type: string }>; message: string }
  | { kind: "alternative"; message?: string };

const initialSearches = ["classic horror", "silent film", "Charlie Chaplin", "science fiction"];

export default function Home() {
  const [query, setQuery] = useState("");
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [watching, setWatching] = useState<Movie | null>(null);
  const [watchResult, setWatchResult] = useState<WatchResult | null>(null);
  const [watchLoading, setWatchLoading] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  async function search(term: string) {
    const value = term.trim();
    if (!value) return;
    setQuery(value);
    setLoading(true);
    setSearched(true);
    setWatching(null);
    setWatchResult(null);
    try {
      const response = await fetch("/api/search?q=" + encodeURIComponent(value));
      const data = await response.json();
      setMovies(Array.isArray(data.results) ? data.results : []);
      setConfigured(Boolean(data.configured));
    } catch {
      setMovies([]);
    } finally {
      setLoading(false);
    }
  }

  async function openWatch(movie: Movie) {
    setWatching(movie);
    setWatchResult(null);
    setWatchLoading(true);
    setPlayerError(false);
    try {
      const response = await fetch("/api/watch?id=" + encodeURIComponent(movie.id));
      const data = await response.json();
      setWatchResult(data as WatchResult);
    } catch {
      setWatchResult({ kind: "alternative", message: "Viewing options could not be loaded. Please try again." });
    } finally {
      setWatchLoading(false);
    }
  }

  function closeWatch() {
    setWatching(null);
    setWatchResult(null);
    setPlayerError(false);
  }

  useEffect(() => {
    if (watchResult?.kind === "direct" && videoRef.current) {
      videoRef.current.load();
      const playAttempt = videoRef.current.play();
      if (playAttempt) playAttempt.catch(() => setPlayerError(true));
    }
  }, [watchResult]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void search(query);
  }

  return (
    <main className="shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar">
        <a className="brand" href="#" aria-label="Redglass home">
          <span className="brand-mark">R</span>
          <span>REDGLASS<span className="brand-dot">.</span></span>
        </a>
        <nav className="nav-links" aria-label="Main navigation">
          <a href="#discover">Discover</a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <span className="status-pill"><span className="status-dot" /> CINEMA, OPEN</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span /> YOUR NEXT FILM IS WAITING</div>
          <h1>Less searching.<br /><em>More cinema.</em></h1>
          <p className="hero-subtitle">A world of films in one place. Play verified open-license classics directly, or jump to the official service for everything else.</p>
          <form className="searchbar" onSubmit={submitSearch}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></svg>
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a film, actor, or genre..." aria-label="Search films" />
            <button type="submit" disabled={!query.trim() || loading}>{loading ? "SEARCHING..." : "SEARCH"} <span>↗</span></button>
          </form>
          <div className="quick-searches"><span>TRY</span>{initialSearches.map((term) => <button key={term} onClick={() => void search(term)}>{term}</button>)}</div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-glow" />
          <div className="art-frame">
            <div className="art-orbit orbit-a" />
            <div className="art-orbit orbit-b" />
            <div className="art-disc"><span>R</span></div>
            <div className="art-caption"><span>THE ART OF</span><strong>WATCHING</strong><small>GOOD STORIES NEVER END</small></div>
          </div>
          <div className="floating-note note-top"><span className="note-icon">✦</span><span>CURATED FOR<br /><b>CURIOUS MINDS</b></span></div>
          <div className="floating-note note-bottom"><span className="live-dot" /> OPEN FILM ARCHIVE <b>↗</b></div>
        </div>
      </section>

      <section className="trust-row" id="how-it-works">
        <div><span className="trust-icon">▶</span><span><b>Direct playback</b><small>Verified open-license films</small></span></div>
        <div><span className="trust-icon">⌕</span><span><b>One-click discovery</b><small>No manual URL hunting</small></span></div>
        <div><span className="trust-icon">♡</span><span><b>Legal options</b><small>Official services when needed</small></span></div>
      </section>

      <section className="catalogue" id="discover">
        <div className="section-heading">
          <div><div className="eyebrow"><span /> THE COLLECTION</div><h2>{searched ? "Search results" : "Find your next favourite"}</h2></div>
          {searched && <span className="result-count">{movies.length} TITLES FOUND</span>}
        </div>

        {!searched && (
          <div className="empty-state">
            <div className="empty-symbol">✳</div>
            <h3>Your cinema starts here.</h3>
            <p>Search for a film or choose one of the searches above. Open-license films with verified video files can play right here.</p>
          </div>
        )}

        {loading && <div className="loading-grid">{[1,2,3,4].map((n) => <div className="skeleton" key={n} />)}</div>}

        {!loading && searched && movies.length > 0 && (
          <div className="movie-grid">
            {movies.map((movie) => (
              <article className="movie-card" key={movie.id}>
                <div className="poster">
                  {movie.poster ? <img src={movie.poster} alt="" loading="lazy" /> : <div className="poster-fallback"><span>✳</span><small>REDGLASS<br />OPEN CINEMA</small></div>}
                  <div className="poster-shade" />
                  <span className={"availability " + (movie.source === "open" ? "available" : "discoverable")}>{movie.source === "open" || movie.source === "vimeo" ? "● PLAYABLE" : "◌ WATCH OPTIONS"}</span>
                  <button className="poster-play" onClick={() => void openWatch(movie)} aria-label={"Watch " + movie.title}>▶</button>
                </div>
                <div className="movie-info">
                  <div className="movie-title-row"><h3>{movie.title}</h3>{movie.rating !== null && <span className="rating">★ {movie.rating.toFixed(1)}</span>}</div>
                  <p>{movie.year || "Classic cinema"} <span>·</span> {movie.source === "vimeo" ? "Vimeo OTT" : movie.source === "open" ? "Open cinema" : "Movie catalogue"}</p>
                  <button className="watch-button" onClick={() => void openWatch(movie)}>WATCH NOW <span>↗</span></button>
                </div>
              </article>
            ))}
          </div>
        )}

        {!loading && searched && movies.length === 0 && (
          <div className="empty-state compact">
            <div className="empty-symbol">⌕</div>
            <h3>No matching titles yet.</h3>
            <p>Try a different title or a broader search. The catalogue can also include films from your TMDB account once configured.</p>
          </div>
        )}

        {!configured && searched && <p className="setup-hint">Cinemeta search is available now. Add a TMDB read access token to enable additional catalogue data and regional provider availability.</p>}
      </section>

      <footer className="footer">
        <a className="brand" href="#"><span className="brand-mark">R</span><span>REDGLASS<span className="brand-dot">.</span></span></a>
        <p>Films worth finding. Stories worth watching.</p>
        <span>© {new Date().getFullYear()} REDGLASS CINEMA</span>
      </footer>

      {watching && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeWatch(); }}>
          <section className="watch-modal" role="dialog" aria-modal="true" aria-labelledby="watch-title">
            <button className="modal-close" onClick={closeWatch} aria-label="Close">×</button>
            <div className="modal-eyebrow"><span /> YOUR MOVIE IS READY</div>
            <h2 id="watch-title">{watching.title}</h2>
            <p className="modal-description">{watching.overview}</p>
            {watchLoading && <div className="resolver-loading"><div className="spinner" /><span>CHECKING AVAILABLE WAYS TO WATCH</span></div>}
            {!watchLoading && watchResult?.kind === "direct" && (
              <div className="direct-player">
                <video ref={videoRef} controls playsInline preload="metadata" src={watchResult.film.videoUrl} onError={() => setPlayerError(true)}>
                  Your browser does not support video playback.
                </video>
                {playerError && <p className="player-note">The source is verified, but your browser could not start it. Open the film at the Internet Archive to use its player.</p>}
                <div className="license-line"><span className="live-dot" /> VERIFIED {watchResult.film.licenseName.toUpperCase()} <a href={watchResult.film.licenseUrl} target="_blank" rel="noreferrer">LICENSE ↗</a></div>
                <a className="text-link" href={watchResult.film.pageUrl} target="_blank" rel="noreferrer">Open source page at Internet Archive ↗</a>
              </div>
            )}
            {!watchLoading && watchResult?.kind === "vimeo" && (
              <div className="direct-player">
                <div className="youtube-player">
                  <iframe
                    src={watchResult.film.embedUrl}
                    title={watchResult.film.title}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
                <div className="license-line"><span className="live-dot" /> CONNECTED VIMEO OTT PUBLIC CATALOGUE</div>
                <p className="small-note">Playing through the connected distributor's official player.</p>
              </div>
            )}
            {!watchLoading && watchResult?.kind === "youtube" && (
              <div className="direct-player">
                <div className="youtube-player">
                  <iframe
                    src={watchResult.film.embedUrl}
                    title={watchResult.film.videoTitle}
                    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                    allowFullScreen
                    referrerPolicy="strict-origin-when-cross-origin"
                  />
                </div>
                <div className="license-line"><span className="live-dot" /> YOUTUBE CREATIVE COMMONS <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">LICENSE INFO ↗</a></div>
                <p className="small-note">Playing through YouTube's official embedded player. Video: {watchResult.film.videoTitle} · Channel: {watchResult.film.channelTitle}</p>
                <a className="text-link" href={watchResult.film.watchUrl} target="_blank" rel="noreferrer">Open original on YouTube ↗</a>
              </div>
            )}
            {!watchLoading && watchResult?.kind === "providers" && (
              <div className="provider-panel">
                <div className="fallback-heading"><span className="fallback-icon">↗</span><div><b>Choose where to watch</b><small>Official services for your region ({watchResult.region})</small></div></div>
                {watchResult.providers.length > 0 ? (
                  <div className="provider-list">
                    {watchResult.providers.map((provider) => (
                      <div className="provider-row" key={provider.id + provider.type}>
                        <span className="provider-name">{provider.logo && <img src={provider.logo} alt="" />}{provider.name}</span>
                        <span className="provider-type">{provider.type}</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="provider-empty">{watchResult.message}</p>}
                {watchResult.providerPage && <a className="primary-link" href={watchResult.providerPage} target="_blank" rel="noreferrer">VIEW WATCHING OPTIONS <span>↗</span></a>}
                <p className="small-note">Provider availability and prices can change. Playback happens on the provider's official service.</p>
              </div>
            )}
            {!watchLoading && watchResult?.kind === "alternative" && (
              <div className="provider-panel">
                <div className="fallback-heading"><span className="fallback-icon">✦</span><div><b>Let's find another way</b><small>{watchResult.message || "We couldn't verify a direct stream for this title."}</small></div></div>
                <p className="provider-empty">No unverified stream will be passed off as playable. Try another title or check the official catalogue.</p>
                <button className="primary-link as-button" onClick={() => { closeWatch(); document.getElementById("discover")?.scrollIntoView({ behavior: "smooth" }); }}>BACK TO FILMS <span>↗</span></button>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
