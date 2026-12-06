import { NextResponse } from "next/server";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { CinemetaMovie, CinemetaType, getCinemetaTop } from "@/lib/cinemeta";
import { searchWikimediaCommonsFilms } from "@/lib/wikimedia-commons";
import type { CommonsFilm } from "@/lib/wikimedia-commons";

export const revalidate = 1800;

type TmdbItem = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  media_type?: "movie" | "tv" | "person";
  genre_ids?: number[];
  original_language?: string;
};

type ShelfItem = {
  id: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  rating: number | null;
  mediaType: "movie" | "tv";
  source: "catalogue" | "commons";
  directAvailable?: boolean;
};

function mapItem(item: TmdbItem, fallbackType?: "movie" | "tv"): ShelfItem | null {
  const mediaType = item.media_type === "tv" || fallbackType === "tv" ? "tv" : "movie";
  const title = item.title || item.name || "";
  if (!title || !Number.isFinite(item.id)) return null;

  return {
    id: "tmdb:" + mediaType + ":" + item.id,
    title,
    year: (item.release_date || item.first_air_date || "").slice(0, 4),
    overview: item.overview || "Discover more about this title.",
    poster: posterUrl(item.poster_path),
    backdrop: posterUrl(item.backdrop_path, "original"),
    rating: typeof item.vote_average === "number" && item.vote_average > 0
      ? Math.round(item.vote_average * 10) / 10
      : null,
    mediaType,
    source: "catalogue"
  };
}

function mapCinemetaItem(item: CinemetaMovie, type: CinemetaType): ShelfItem | null {
  const title = item.name || item.title || "";
  const imdbId = item.imdb_id || item.id;
  if (!title.trim() || !/^tt\d{5,12}$/.test(imdbId || "")) return null;

  const yearValue = item.year ? String(item.year) : item.released?.slice(0, 4) || "";
  const ratingValue = item.imdbRating ? Number(item.imdbRating) : NaN;
  return {
    id: "cinemeta:" + type + ":" + imdbId,
    title,
    year: yearValue,
    overview: item.description || "Discover more about this title.",
    poster: item.poster || null,
    backdrop: item.background || null,
    rating: Number.isFinite(ratingValue) ? ratingValue : null,
    mediaType: type === "series" ? "tv" : "movie",
    source: "catalogue"
  };
}

function mapCommonsItems(items: CommonsFilm[]): ShelfItem[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    year: item.year,
    overview: item.overview,
    poster: item.poster,
    backdrop: null,
    rating: null,
    mediaType: "movie" as const,
    source: "commons" as const,
    directAvailable: true
  }));
}
function mapList(items: TmdbItem[] | undefined, type?: "movie" | "tv", limit = 18): ShelfItem[] {
  return (items || [])
    .map((item) => mapItem(item, type))
    .filter((item): item is ShelfItem => Boolean(item))
    .filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index)
    .slice(0, limit);
}

export async function GET() {
  const region = regionCode();

  // Cinemeta is a public no-key metadata fallback, so the homepage is not blank
  // when an operator has not configured a TMDB credential yet.
  if (!tmdbConfigured()) {
    const [cinemetaMovies, cinemetaSeries, commonsDocumentaries, commonsAnimation] = await Promise.all([
      getCinemetaTop("movie", 20),
      getCinemetaTop("series", 20),
      searchWikimediaCommonsFilms("short documentary", "documentary", 8),
      searchWikimediaCommonsFilms("animated short film", "cartoon", 8)
    ]);
    const movies = cinemetaMovies
      .map((item) => mapCinemetaItem(item, "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const series = cinemetaSeries
      .map((item) => mapCinemetaItem(item, "series"))
      .filter((item): item is ShelfItem => Boolean(item));
    const mixed = [...movies.slice(0, 10), ...series.slice(0, 10)];
    const commonsItems = mapCommonsItems([...commonsDocumentaries, ...commonsAnimation]);
    const shelves = [
      { id: "trending", title: "Popular right now", eyebrow: "DISCOVER MOVIES AND SERIES", items: mixed },
      { id: "movies", title: "Popular movies", eyebrow: "FEATURE FILMS TO GET LOST IN", items: movies },
      { id: "series", title: "Popular series", eyebrow: "YOUR NEXT BINGE STARTS HERE", items: series },
      { id: "open-licensed", title: "Openly licensed films & animation", eyebrow: "DIRECT PLAYBACK · OPEN LICENCES", items: commonsItems }
    ].filter((shelf) => shelf.items.length > 0);

    return NextResponse.json({
      region,
      configured: false,
      featured: mixed[0] || movies[0] || series[0] || commonsItems[0] || null,
      shelves
    }, {
      headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" }
    });
  }

  const [
    trending,
    nowPlaying,
    upcoming,
    popularMovies,
    popularSeries,
    topMovies,
    animeMovies,
    animeSeries,
    cartoons,
    documentaries,
    commonsDocumentaries,
    commonsAnimation
  ] = await Promise.all([
    tmdbRequest<{ results?: TmdbItem[] }>("/trending/all/week", { language: "en-US" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/now_playing", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/upcoming", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/popular", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/popular", { language: "en-US", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/top_rated", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/movie", {
      language: "en-US", sort_by: "popularity.desc", with_genres: "16",
      with_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/tv", {
      language: "en-US", sort_by: "popularity.desc", with_genres: "16",
      with_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/movie", {
      language: "en-US", sort_by: "popularity.desc", with_genres: "16",
      without_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/movie", {
      language: "en-US", sort_by: "popularity.desc", with_genres: "99", page: "1"
    }),
    searchWikimediaCommonsFilms("short documentary", "documentary", 8),
    searchWikimediaCommonsFilms("animated short film", "cartoon", 8)
  ]);

  const trendingItems = mapList(trending?.results, undefined, 20);
  const releases = mapList([
    ...(nowPlaying?.results || []).map((item) => ({ ...item, media_type: "movie" as const })),
    ...(upcoming?.results || []).map((item) => ({ ...item, media_type: "movie" as const }))
  ], "movie", 20);

  const shelves = [
    { id: "trending", title: "Trending now", eyebrow: "THE TITLES EVERYONE IS TALKING ABOUT", items: trendingItems },
    { id: "top10", title: "Top 10 in cinema", eyebrow: "POPULARITY, RANKED", items: mapList(popularMovies?.results, "movie", 10) },
    { id: "new-releases", title: "New releases", eyebrow: "JUST ARRIVED AND COMING SOON", items: releases },
    { id: "movies", title: "Popular movies", eyebrow: "FEATURE FILMS TO GET LOST IN", items: mapList(popularMovies?.results, "movie") },
    { id: "series", title: "Popular series", eyebrow: "YOUR NEXT BINGE STARTS HERE", items: mapList(popularSeries?.results, "tv") },
    { id: "anime", title: "Anime", eyebrow: "ANIMATION FROM JAPAN", items: mapList([
      ...(animeSeries?.results || []).map((item) => ({ ...item, media_type: "tv" as const })),
      ...(animeMovies?.results || []).map((item) => ({ ...item, media_type: "movie" as const }))
    ]) },
    { id: "cartoons", title: "Animation & cartoons", eyebrow: "ANIMATION FOR EVERY MOOD", items: mapList(cartoons?.results, "movie") },
    { id: "documentaries", title: "Documentaries", eyebrow: "REAL STORIES. BIG IDEAS.", items: mapList(documentaries?.results, "movie") },
    { id: "critics", title: "Top rated movies", eyebrow: "HIGHLY RATED BY THE COMMUNITY", items: mapList(topMovies?.results, "movie") },
    { id: "open-licensed", title: "Openly licensed films & animation", eyebrow: "DIRECT PLAYBACK · OPEN LICENCES", items: mapCommonsItems([...commonsDocumentaries, ...commonsAnimation]) }
  ].filter((shelf) => shelf.items.length > 0);

  return NextResponse.json({
    region,
    configured: tmdbConfigured(),
    featured: trendingItems[0] || releases[0] || popularMovies?.results?.map((item) => mapItem(item, "movie")).find(Boolean) || null,
    shelves
  }, {
    headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" }
  });
}
