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
      if (!response.ok) throw new Error("Richiesta del catalogo per genere non riuscita.");
      const data = await response.json() as GenreMoviesResponse;
      if (controller.signal.aborted) return;

      if (!data.configured && !Array.isArray(data.results)) {
        setError(data.message || "Per sfogliare i generi è necessario collegare i metadati TMDB.");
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
        ? "Impossibile caricare altri titoli. Riprova."
        : "Impossibile caricare i titoli di questo genere. Riprova.");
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
        if (!response.ok) throw new Error("Richiesta dell’elenco dei generi non riuscita.");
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
          setError(data.message || "La consultazione dei generi non è disponibile al momento.");
        }
      })
      .catch((cause) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setError("Impossibile caricare i generi dei film. Riprova.");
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
    <section className="genre-browser" id="genres" aria-label="Sfoglia i generi dei film">
      <div className="genre-browser-heading">
        <div>
          <span className="shelf-eyebrow">TROVA IL TUO PROSSIMO PREFERITO</span>
          <h2>Sfoglia per genere</h2>
          <p>Esplora i film in base alla storia che vuoi vivere.</p>
        </div>
        <span className="genre-browser-count">COLLEZIONI DI FILM</span>
      </div>

      {loadingGenres && <div className="genre-state">Caricamento dei generi…</div>}

      {!loadingGenres && genres.length > 0 && (
        <>
          <div className="genre-chip-list" role="group" aria-label="Generi dei film">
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
            <h3>{selectedGenre ? selectedGenre.name : "Film"}</h3>
            <span>{movies.length ? movies.length + " TITOLI CARICATI" : "SCOPERTA DEI FILM"}</span>
          </div>

          {loadingMovies && movies.length === 0 && <div className="genre-state">Loading {selectedGenre?.name || "genre"} movies…</div>}

          {!loadingMovies && movies.length === 0 && !error && (
            <div className="genre-state">Nessun film trovato per questo genere.</div>
          )}

          {movies.length > 0 && (
            <div className="title-grid genre-title-grid">
              {movies.map((item) => (
                <button className="title-card" key={item.id} type="button" onClick={() => openTitle(item)}>
                  <span className="poster-wrap">
                    {item.poster
                      ? <img className="poster-image" src={item.poster} alt="" loading="lazy" />
                      : <span className="poster-placeholder"><span>✦</span><small>ALFAMVIES</small></span>}
                    <span className="poster-shade" />
                    <span className="poster-play"><span>↗</span></span>
                  </span>
                  <span className="title-card-copy">
                    <span className="title-row">
                      <strong>{item.title}</strong>
                      {item.rating !== null && <span className="rating">★ {item.rating.toFixed(1)}</span>}
                    </span>
                    <span className="title-meta">{item.year || "Film"} <i>•</i> Film</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {loadingMovies && movies.length > 0 && <div className="genre-state">Caricamento di altri titoli…</div>}

          {!loadingMovies && page < totalPages && movies.length > 0 && (
            <button
              className="genre-load-more"
              type="button"
              onClick={() => void loadGenre(selectedGenreId as number, page + 1, true)}
            >
              CARICA ALTRI {selectedGenre?.name.toUpperCase()} FILM <span>↓</span>
            </button>
          )}
        </>
      )}

      {!loadingGenres && error && <div className="genre-state genre-state-error" role="status">{error}</div>}
    </section>
  );
}
