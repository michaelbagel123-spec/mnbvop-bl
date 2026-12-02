import { NextRequest, NextResponse } from "next/server";
import { searchOpenFilms } from "@/lib/archive";
import { posterUrl, regionCode, tmdbRequest, TmdbMovie } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  if (!query) return NextResponse.json({ results: [], configured: Boolean(process.env.TMDB_READ_ACCESS_TOKEN) });

  const [tmdb, openFilms] = await Promise.all([
    tmdbRequest<{ results?: TmdbMovie[] }>("/search/movie", {
      query,
      include_adult: "false",
      language: "en-US",
      region: regionCode(),
      page: "1"
    }),
    searchOpenFilms(query, 8)
  ]);

  const commercial = (tmdb?.results || []).slice(0, 12).map((movie) => ({
    id: "tmdb:" + movie.id,
    source: "catalogue" as const,
    title: movie.title,
    year: movie.release_date?.slice(0, 4) || "",
    overview: movie.overview || "Movie details are available. Choose Watch Now to check legal viewing options.",
    poster: posterUrl(movie.poster_path),
    rating: movie.vote_average ? Math.round(movie.vote_average * 10) / 10 : null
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

  return NextResponse.json({
    results: [...open, ...commercial],
    configured: Boolean(process.env.TMDB_READ_ACCESS_TOKEN),
    region: regionCode()
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
