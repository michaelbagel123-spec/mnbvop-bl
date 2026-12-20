import { NextRequest, NextResponse } from "next/server";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

type TmdbMovie = {
  id: number;
  title?: string;
  overview?: string;
  release_date?: string;
  poster_path?: string | null;
  vote_average?: number;
};

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  const rawId = (await params).id;
  const genreId = Number(rawId);
  if (!/^\d+$/.test(rawId) || !Number.isSafeInteger(genreId) || genreId <= 0) {
    return NextResponse.json({ results: [], message: "Genere di film non valido." }, { status: 400 });
  }

  const requestedPage = Number(request.nextUrl.searchParams.get("page") || "1");
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(500, Math.max(1, requestedPage))
    : 1;

  const data = await tmdbRequest<{
    page?: number;
    total_pages?: number;
    results?: TmdbMovie[];
  }>("/discover/movie", {
    language: "it-IT",
    region: regionCode(),
    with_genres: String(genreId),
    sort_by: "popularity.desc",
    include_adult: "false",
    page: String(page)
  });

  if (!data) {
    return NextResponse.json({
      results: [],
      page,
      totalPages: 0,
      configured: tmdbConfigured(),
      message: tmdbConfigured()
        ? "TMDB could not return this genre right now. Please try again."
        : "Genre browsing needs the existing TMDB server token or API key."
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  }

  const results = (data.results || [])
    .filter((item) => Number.isSafeInteger(item.id) && item.id > 0 && Boolean(item.title))
    .map((item) => ({
      id: "tmdb:movie:" + item.id,
      source: "catalogue" as const,
      mediaType: "movie" as const,
      title: item.title || "Film senza titolo",
      year: (item.release_date || "").slice(0, 4),
      overview: item.overview || "Scopri di più su questo film.",
      poster: posterUrl(item.poster_path),
      rating: typeof item.vote_average === "number" && item.vote_average > 0
        ? Math.round(item.vote_average * 10) / 10
        : null
    }));

  return NextResponse.json({
    results,
    page: data.page || page,
    totalPages: Math.min(500, data.total_pages || page),
    configured: true,
    message: ""
  }, {
    headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=1800" }
  });
}
