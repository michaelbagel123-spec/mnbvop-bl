import { NextRequest, NextResponse } from "next/server";
import { searchOpenFilms } from "@/lib/archive";
import { searchCinemetaMovies } from "@/lib/cinemeta";
import { searchVimeoPublicFilms, vimeoOttConfigured } from "@/lib/vimeo-ott";
import { posterUrl, regionCode, tmdbRequest, TmdbMovie } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

function deduplicate<T extends { title: string; year: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = item.title.toLocaleLowerCase().normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim() + "|" + item.year;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  if (!query) {
    return NextResponse.json({
      results: [],
      configured: Boolean(process.env.TMDB_READ_ACCESS_TOKEN),
      catalogueSources: ["cinemeta", "internet-archive", ...(vimeoOttConfigured() ? ["vimeo-ott"] : [])]
    });
  }

  const [tmdb, openFilms, cinemetaMovies, vimeoFilms] = await Promise.all([
    tmdbRequest<{ results?: TmdbMovie[] }>("/search/movie", {
      query,
      include_adult: "false",
      language: "en-US",
      region: regionCode(),
      page: "1"
    }),
    searchOpenFilms(query, 8),
    searchCinemetaMovies(query, 16),
    searchVimeoPublicFilms(query, 8)
  ]);

  const commercial = (tmdb?.results || []).slice(0, 12).map((movie) => ({
    id: "tmdb:" + movie.id,
    source: "catalogue" as const,
    title: movie.title,
    year: movie.release_date?.slice(0, 4) || "",
    overview: movie.overview || "Movie details are available. Choose Watch Now to check playback options.",
    poster: posterUrl(movie.poster_path),
    rating: movie.vote_average ? Math.round(movie.vote_average * 10) / 10 : null
  }));

  const cinemeta = cinemetaMovies.map((movie) => ({
    id: "cinemeta:" + (movie.imdb_id || movie.id),
    source: "catalogue" as const,
    title: movie.name || movie.title || "",
    year: movie.year ? String(movie.year) : movie.released?.slice(0, 4) || "",
    overview: movie.description || "Movie details are available. Choose Watch Now to check playback options.",
    poster: movie.poster || null,
    rating: movie.imdbRating
      ? Number.isFinite(Number(movie.imdbRating)) ? Number(movie.imdbRating) : null
      : null
  }));

  const vimeo = vimeoFilms.map((film) => ({
    id: film.id,
    source: "vimeo" as const,
    title: film.title,
    year: film.year,
    overview: film.overview,
    poster: film.poster,
    rating: null,
    directAvailable: true
  }));

  const open = openFilms.map((film) => ({
    id: film.id,
    source: "open" as const,
    title: film.title,
    year: film.year || "",
    overview: film.overview,
    poster: null,
    rating: null,
    directAvailable: true
  }));

  // Prefer locally playable archive items, then TMDB records, then Cinemeta.
  // Cinemeta provides a no-key catalogue fallback when no TMDB token is configured.
  const results = deduplicate([...vimeo, ...open, ...commercial, ...cinemeta]).slice(0, 24);

  return NextResponse.json({
    results,
    configured: Boolean(process.env.TMDB_READ_ACCESS_TOKEN),
    catalogueSources: [
      ...(tmdb?.results?.length ? ["tmdb"] : []),
      ...(cinemeta.length ? ["cinemeta"] : []),
      ...(open.length ? ["internet-archive"] : []),
      ...(vimeo.length ? ["vimeo-ott"] : [])
    ],
    region: regionCode()
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
