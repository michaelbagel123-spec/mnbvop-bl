"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type MediaType = "movie" | "tv" | "live";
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

type Genre = { id: number; name: string };
type GenreListResponse = {
  genres?: Genre[];
  configured?: boolean;
  message?: string;
};
type GenreMoviesResponse = {
  results?: CatalogueItem[];
  page?: number;
  totalPages?: number;
  configured?: boolean;
  message?: string;
};

export function GenreBrowser({
  openTitle
}: {
  openTitle: (item: CatalogueItem) => void;
}) {
  const [genres, setGenres] = useState<Genre[]>([]);
  const [selectedGenreId, setSelectedGenreId] = useState<number | null>(null);
  const [movies, setMovies] = useState<CatalogueItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingGenres, setLoadingGenres] = useState(true);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController | null>(null);

  const loadGenre = useCallback(async (genreId: number, requestedPage = 1, append = false) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoadingMovies(true);
    if (!append) {
      setMovies([]);
      setError("");
    }

    try {
      const response = await fetch(
        "/api/genres/" + genreId + "?page=" + requestedPage,
        { cache: "no-store", signal: controller.signal }
      );
      if (!response.ok) throw new Error("Genre catalogue request failed.");
      const data = await response.json() as GenreMoviesResponse;
      if (controller.signal.aborted) return;

      if (!data.configured && !Array.isArray(data.results)) {
        setError(data.message || "Genre browsing needs a TMDB metadata connection.");
        setMovies([]);
        return;
      }

      const results = Array.isArray(data.results) ? data.results : [];
      setMovies((current) => append
        ? [...current, ...results.filter((item) => !current.some((existing) => existing.id === item.id))]
        : results
      );
      setPage(typeof data.page === "number" ? data.page : requestedPage);
      setTotalPages(typeof data.totalPages === "number" ? data.totalPages : requestedPage);
      setError(data.message || "");
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setError(append
        ? "More titles could not be loaded. Please try again."
        : "Titles in this genre could not be loaded. Please try again.");
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setLoadingMovies(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/genres", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Genre list request failed.");
        return await response.json() as GenreListResponse;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        const availableGenres = Array.isArray(data.genres) ? data.genres : [];
        setGenres(availableGenres);
        if (availableGenres.length > 0) {
          setSelectedGenreId(availableGenres[0].id);
          void loadGenre(availableGenres[0].id);
        } else {
          setError(data.message || "Genre browsing is not available right now.");
        }
      })
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError("Movie genres could not be loaded. Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingGenres(false);
      });

    return () => {
      controller.abort();
      requestRef.current?.abort();
    };
  }, [loadGenre]);

  const selectedGenre = genres.find((genre) => genre.id === selectedGenreId);

  // Keep the homepage clean when genre metadata is not connected yet.
  if (!loadingGenres && genres.length === 0) return null;

  return (
    <section className="genre-browser" id="genres" aria-label="Browse movie genres">
      <div className="genre-browser-heading">
        <div>
          <span className="shelf-eyebrow">FIND YOUR NEXT FAVOURITE</span>
          <h2>Browse by genre</h2>
          <p>Explore films by the kind of story you are in the mood for.</p>
        </div>
        <span className="genre-browser-count">MOVIE COLLECTIONS</span>
      </div>

      {loadingGenres && <div className="genre-state">Loading movie genres…</div>}

      {!loadingGenres && genres.length > 0 && (
        <>
          <div className="genre-chip-list" role="group" aria-label="Movie genres">
            {genres.map((genre) => (
              <button
                key={genre.id}
                type="button"
                className={selectedGenreId === genre.id ? "genre-chip active" : "genre-chip"}
                aria-pressed={selectedGenreId === genre.id}
                onClick={() => {
                  setSelectedGenreId(genre.id);
                  void loadGenre(genre.id);
                }}
              >
                {genre.name}
              </button>
            ))}
          </div>

          <div className="genre-results-heading">
            <h3>{selectedGenre ? selectedGenre.name : "Movies"}</h3>
            <span>{movies.length ? movies.length + " TITLES LOADED" : "MOVIE DISCOVERY"}</span>
          </div>

          {loadingMovies && movies.length === 0 && <div className="genre-state">Loading {selectedGenre?.name || "genre"} movies…</div>}

          {!loadingMovies && movies.length === 0 && !error && (
            <div className="genre-state">No movies were returned for this genre.</div>
          )}

          {movies.length > 0 && (
            <div className="title-grid genre-title-grid">
              {movies.map((item) => (
                <button className="title-card" key={item.id} type="button" onClick={() => openTitle(item)}>
                  <span className="poster-wrap">
                    {item.poster || item.backdrop
                      ? <img className="poster-image" src={item.poster || item.backdrop || ""} alt="" loading="lazy" decoding="async" onError={(event) => { event.currentTarget.style.display = "none"; }} />
                      : <span className="poster-placeholder"><span>✦</span><small>ALFAMVIES</small></span>}
                    <span className="poster-shade" />
                    <span className="poster-play"><span>↗</span></span>
                  </span>
                  <span className="title-card-copy">
                    <span className="title-row">
                      <strong>{item.title}</strong>
                      {item.rating !== null && <span className="rating">★ {item.rating.toFixed(1)}</span>}
                    </span>
                    <span className="title-meta">{item.year || "Feature"} <i>•</i> Movie</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {loadingMovies && movies.length > 0 && <div className="genre-state">Loading more titles…</div>}

          {!loadingMovies && page < totalPages && movies.length > 0 && (
            <button
              className="genre-load-more"
              type="button"
              onClick={() => void loadGenre(selectedGenreId as number, page + 1, true)}
            >
              LOAD MORE {selectedGenre?.name.toUpperCase()} MOVIES <span>↓</span>
            </button>
          )}
        </>
      )}

      {!loadingGenres && error && <div className="genre-state genre-state-error" role="status">{error}</div>}
    </section>
  );
}
