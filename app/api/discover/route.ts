import { NextResponse } from "next/server";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { CinemetaMovie, CinemetaType, getCinemetaTop } from "@/lib/cinemeta";
import { getAniListTrendingAnime, type AniListAnimeItem } from "@/lib/anilist";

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
  source: "catalogue";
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

function mapAniListItem(item: AniListAnimeItem): ShelfItem {
  return {
    id: "anilist:" + item.id,
    title: item.title,
    year: item.year,
    overview: item.overview,
    poster: item.poster,
    backdrop: item.backdrop,
    rating: item.rating,
    mediaType: item.mediaType,
    source: "catalogue"
  };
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
    const [cinemetaMovies, cinemetaSeries, trendingAnime] = await Promise.all([
      getCinemetaTop("movie", 20),
      getCinemetaTop("series", 20),
      getAniListTrendingAnime(20)
    ]);
    const movies = cinemetaMovies
      .map((item) => mapCinemetaItem(item, "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const series = cinemetaSeries
      .map((item) => mapCinemetaItem(item, "series"))
      .filter((item): item is ShelfItem => Boolean(item));
    const mixed = [...movies.slice(0, 10), ...series.slice(0, 10)];
    const anime = trendingAnime.map(mapAniListItem);
    const topMovies = [...cinemetaMovies]
      .filter((item) => Number.isFinite(Number(item.imdbRating)) && Number(item.imdbRating) > 0)
      .sort((a, b) => Number(b.imdbRating) - Number(a.imdbRating))
      .map((item) => mapCinemetaItem(item, "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const topSeries = [...cinemetaSeries]
      .filter((item) => Number.isFinite(Number(item.imdbRating)) && Number(item.imdbRating) > 0)
      .sort((a, b) => Number(b.imdbRating) - Number(a.imdbRating))
      .map((item) => mapCinemetaItem(item, "series"))
      .filter((item): item is ShelfItem => Boolean(item));
    const genreShelf = (items: CinemetaMovie[], genre: string) => items
      .filter((item) => item.genres?.some((value) => value.toLocaleLowerCase() === genre.toLocaleLowerCase()))
      .map((item) => mapCinemetaItem(item, item.type === "series" ? "series" : "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const featuredItems = [...movies.slice(0, 3), ...series.slice(0, 3)];
    const shelves = [
      { id: "trending", title: "Trending This Week", eyebrow: "THE TITLES EVERYONE IS TALKING ABOUT", items: mixed },
      { id: "movies", title: "Popular Movies", eyebrow: "MOVIES WORTH YOUR TIME", items: movies },
      { id: "series", title: "Popular TV Shows", eyebrow: "YOUR NEXT BINGE STARTS HERE", items: series },
      { id: "top-movies", title: "Top Rated Movies", eyebrow: "THE HIGHEST-RATED FILMS", items: topMovies },
      { id: "top-series", title: "Top Rated TV Shows", eyebrow: "SERIES WITH THE BEST RATINGS", items: topSeries },
      { id: "anime", title: "Trending Anime", eyebrow: "ANIME DISCOVERY POWERED BY ANILIST", items: anime },
      { id: "animation", title: "Animation", eyebrow: "ANIMATED STORIES FOR EVERY MOOD", items: genreShelf([...cinemetaMovies, ...cinemetaSeries], "Animation") },
      { id: "adventure", title: "Adventure", eyebrow: "GO SOMEWHERE UNEXPECTED", items: genreShelf([...cinemetaMovies, ...cinemetaSeries], "Adventure") },
      { id: "comedy", title: "Comedy", eyebrow: "A LITTLE SOMETHING TO LAUGH AT", items: genreShelf([...cinemetaMovies, ...cinemetaSeries], "Comedy") },
      { id: "drama", title: "Drama", eyebrow: "STORIES THAT STAY WITH YOU", items: genreShelf([...cinemetaMovies, ...cinemetaSeries], "Drama") }
    ].filter((shelf) => shelf.items.length > 0);

    return NextResponse.json({
      region,
      configured: false,
      featured: featuredItems[0] || anime[0] || movies[0] || series[0] || null,
      featuredItems,
      shelves
    }, {
      headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" }
    });
  }

  const [
    trending,
    trendingToday,
    nowPlaying,
    upcoming,
    popularMovies,
    popularSeries,
    topMovies,
    topSeries,
    airingToday,
    onTheAir,
    animeMovies,
    animeSeries,
    cartoons,
    documentaries,
    trendingAnime
  ] = await Promise.all([
    tmdbRequest<{ results?: TmdbItem[] }>("/trending/all/week", { language: "en-US" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/trending/all/day", { language: "en-US" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/now_playing", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/upcoming", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/popular", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/popular", { language: "en-US", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/top_rated", { language: "en-US", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/top_rated", { language: "en-US", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/airing_today", { language: "en-US", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/on_the_air", { language: "en-US", page: "1" }),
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
    getAniListTrendingAnime(20)
  ]);

  const trendingItems = mapList(trending?.results, undefined, 20);
  const trendingTodayItems = mapList(trendingToday?.results, undefined, 20);
  const anilistAnimeItems = trendingAnime.map(mapAniListItem);
  const tmdbAnimeItems = mapList([
    ...(animeSeries?.results || []).map((item) => ({ ...item, media_type: "tv" as const })),
    ...(animeMovies?.results || []).map((item) => ({ ...item, media_type: "movie" as const }))
  ]);
  const inTheaters = mapList(nowPlaying?.results, "movie", 20);
  const comingSoon = mapList(upcoming?.results, "movie", 20);
  const topSeriesItems = mapList(topSeries?.results, "tv", 20);
  const airingTodayItems = mapList(airingToday?.results, "tv", 20);
  const onTheAirItems = mapList(onTheAir?.results, "tv", 20);

  const topRatedMovies = mapList(topMovies?.results, "movie", 20);
  const shelves = [
    { id: "trending", title: "Trending This Week", eyebrow: "THE TITLES EVERYONE IS TALKING ABOUT", items: trendingItems },
    { id: "trending-today", title: "Trending Today", eyebrow: "POPULAR RIGHT NOW", items: trendingTodayItems },
    { id: "movies", title: "Popular Movies", eyebrow: "MOVIES WORTH YOUR TIME", items: mapList(popularMovies?.results, "movie") },
    { id: "series", title: "Popular TV Shows", eyebrow: "YOUR NEXT BINGE STARTS HERE", items: mapList(popularSeries?.results, "tv") },
    { id: "top10", title: "Top 10 in Cinema", eyebrow: "POPULARITY, RANKED", items: mapList(popularMovies?.results, "movie", 10) },
    { id: "top-movies", title: "Top Rated Movies", eyebrow: "THE HIGHEST-RATED FILMS", items: topRatedMovies },
    { id: "top-series", title: "Top Rated TV Shows", eyebrow: "SERIES WITH THE BEST RATINGS", items: topSeriesItems },
    { id: "new-releases", title: "In Theaters", eyebrow: "NOW PLAYING NEAR YOU", items: inTheaters },
    { id: "coming-soon", title: "Coming Soon", eyebrow: "UP NEXT ON THE BIG SCREEN", items: comingSoon },
    { id: "anime", title: "Trending Anime", eyebrow: "ANIME DISCOVERY POWERED BY ANILIST", items: anilistAnimeItems.length ? anilistAnimeItems : tmdbAnimeItems },
    { id: "airing-today", title: "Airing Today", eyebrow: "NEW EPISODES AND PREMIERES", items: airingTodayItems },
    { id: "on-the-air", title: "On The Air", eyebrow: "CURRENTLY BROADCASTING", items: onTheAirItems },
    { id: "cartoons", title: "Animation & Cartoons", eyebrow: "ANIMATION FOR EVERY MOOD", items: mapList(cartoons?.results, "movie") },
    { id: "documentaries", title: "Documentaries", eyebrow: "REAL STORIES. BIG IDEAS.", items: mapList(documentaries?.results, "movie") }
  ].filter((shelf) => shelf.items.length > 0);

  const featuredItems = trendingItems.slice(0, 6);
  return NextResponse.json({
    region,
    configured: tmdbConfigured(),
    featured: featuredItems[0] || inTheaters[0] || mapList(popularMovies?.results, "movie", 1)[0] || null,
    featuredItems,
    shelves
  }, {
    headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" }
  });
}
