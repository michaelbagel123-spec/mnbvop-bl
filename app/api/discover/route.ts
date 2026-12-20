import { NextResponse } from "next/server";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { CinemetaMovie, CinemetaType, getCinemetaGenre, getCinemetaTop } from "@/lib/cinemeta";
import { getAniListSeasonalAnime, getAniListTrendingAnime, type AniListAnimeItem } from "@/lib/anilist";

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
    overview: item.overview || "Scopri di più su questo titolo.",
    poster: posterUrl(item.poster_path, "w342"),
    backdrop: posterUrl(item.backdrop_path, "w1280"),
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
    overview: item.description || "Scopri di più su questo titolo.",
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
    const [
      cinemetaMovies,
      cinemetaSeries,
      trendingAnime,
      seasonalAnime,
      animationFilmFeed,
      animationSeriesFeed
    ] = await Promise.all([
      getCinemetaTop("movie", 20),
      getCinemetaTop("series", 20),
      getAniListTrendingAnime(20),
      getAniListSeasonalAnime(20),
      getCinemetaGenre("movie", "Animation", 24),
      getCinemetaGenre("series", "Animation", 24)
    ]);
    const movies = cinemetaMovies
      .map((item) => mapCinemetaItem(item, "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const series = cinemetaSeries
      .map((item) => mapCinemetaItem(item, "series"))
      .filter((item): item is ShelfItem => Boolean(item));
    const allMetadata = [...cinemetaMovies, ...cinemetaSeries];
    const topRatedMovies = cinemetaMovies
      .filter((item) => Number.isFinite(Number(item.imdbRating)) && Number(item.imdbRating) > 0)
      .map((item) => mapCinemetaItem(item, "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const topRatedSeries = cinemetaSeries
      .filter((item) => Number.isFinite(Number(item.imdbRating)) && Number(item.imdbRating) > 0)
      .map((item) => mapCinemetaItem(item, "series"))
      .filter((item): item is ShelfItem => Boolean(item));
    const anime = trendingAnime.map(mapAniListItem);
    const currentSeasonAnime = seasonalAnime.map(mapAniListItem);
    const animationFilms = [
      ...animationFilmFeed
        .map((item) => mapCinemetaItem(item, "movie"))
        .filter((item): item is ShelfItem => Boolean(item)),
      ...anime.filter((item) => item.mediaType === "movie")
    ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 24);
    const animationSeries = [
      ...animationSeriesFeed
        .map((item) => mapCinemetaItem(item, "series"))
        .filter((item): item is ShelfItem => Boolean(item)),
      ...anime.filter((item) => item.mediaType === "tv"),
      ...currentSeasonAnime
    ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 24);
    const mixed = [...movies.slice(0, 10), ...series.slice(0, 10)];
    const topTen = [...movies.slice(0, 5), ...series.slice(0, 5)];
    const topRated = [...topRatedMovies, ...topRatedSeries].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 20);
    const genreMatches = (pattern: RegExp) => allMetadata
      .filter((item) => item.genres?.some((value) => pattern.test(value)))
      .map((item) => mapCinemetaItem(item, item.type === "series" ? "series" : "movie"))
      .filter((item): item is ShelfItem => Boolean(item));
    const sciFi = genreMatches(/science fiction|sci[- ]?fi|fantasy/i);
    const action = genreMatches(/action|adventure/i);
    const featuredItems = [...movies.slice(0, 5), ...series.slice(0, 3)];
    const shelves = [
      { id: "top10", title: "Top 10 su ALFAMVIES", eyebrow: "I titoli più visti del momento", description: "I titoli più visti del momento", items: topTen },
      { id: "current-tv", title: "Serie TV in onda e in arrivo", eyebrow: "Nuovi episodi e anteprime in arrivo", description: "Nuovi episodi e anteprime in arrivo", items: series },
      { id: "animation-films", title: "Film d'animazione", eyebrow: "Film animati e anime", description: "Scopri film d'animazione, classici e anime.", items: animationFilms },
      { id: "animation-series", title: "Serie d'animazione", eyebrow: "Serie animate e anime", description: "Scopri serie animate, cartoni e anime.", items: animationSeries },
      { id: "trending", title: "Di tendenza questa settimana", eyebrow: "Cosa si guarda questa settimana", description: "Cosa si guarda questa settimana", items: mixed },
      { id: "top-rated", title: "I più votati", eyebrow: "Film acclamati e grandi classici", description: "Film acclamati e grandi classici", items: topRated },
      { id: "sci-fi", title: "Fantascienza e universi futuri", eyebrow: "Odissee spaziali, futuri distopici e realtà alternative", description: "Odissee spaziali, futuri distopici e realtà alternative", items: sciFi },
      { id: "action", title: "Azione ad alta intensità", eyebrow: "Grandi scene, alta tensione e ritmo travolgente", description: "Grandi scene, alta tensione e ritmo travolgente", items: action },
      { id: "anime", title: "Anime popolari", eyebrow: "Anime del momento e preferiti dai fan", description: "Anime del momento e preferiti dai fan", items: anime },
      { id: "anime-season", title: "In onda questa stagione", eyebrow: "Anime in corso di pubblicazione", description: "Anime indicati come in corso su AniList", items: currentSeasonAnime }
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
    cartoonSeries,
    documentaries,
    trendingAnime,
    seasonalAnime
  ] = await Promise.all([
    tmdbRequest<{ results?: TmdbItem[] }>("/trending/all/week", { language: "it-IT" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/trending/all/day", { language: "it-IT" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/now_playing", { language: "it-IT", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/upcoming", { language: "it-IT", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/popular", { language: "it-IT", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/popular", { language: "it-IT", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/movie/top_rated", { language: "it-IT", region, page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/top_rated", { language: "it-IT", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/airing_today", { language: "it-IT", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/tv/on_the_air", { language: "it-IT", page: "1" }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/movie", {
      language: "it-IT", sort_by: "popularity.desc", with_genres: "16",
      with_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/tv", {
      language: "it-IT", sort_by: "popularity.desc", with_genres: "16",
      with_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/movie", {
      language: "it-IT", sort_by: "popularity.desc", with_genres: "16",
      without_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/tv", {
      language: "it-IT", sort_by: "popularity.desc", with_genres: "16",
      without_original_language: "ja", page: "1"
    }),
    tmdbRequest<{ results?: TmdbItem[] }>("/discover/movie", {
      language: "it-IT", sort_by: "popularity.desc", with_genres: "99", page: "1"
    }),
    getAniListTrendingAnime(20),
    getAniListSeasonalAnime(20)
  ]);

  const trendingItems = mapList(trending?.results, undefined, 20);
  const trendingTodayItems = mapList(trendingToday?.results, undefined, 20);
  const anilistAnimeItems = trendingAnime.map(mapAniListItem);
  const currentSeasonAnimeItems = seasonalAnime.map(mapAniListItem);
  const tmdbAnimeItems = mapList([
    ...(animeSeries?.results || []).map((item) => ({ ...item, media_type: "tv" as const })),
    ...(animeMovies?.results || []).map((item) => ({ ...item, media_type: "movie" as const }))
  ]);
  const animationFilms = [
    ...mapList([
      ...(animeMovies?.results || []).map((item) => ({ ...item, media_type: "movie" as const })),
      ...(cartoons?.results || []).map((item) => ({ ...item, media_type: "movie" as const }))
    ], "movie", 24),
    ...anilistAnimeItems.filter((item) => item.mediaType === "movie")
  ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 24);
  const animationSeries = [
    ...mapList([
      ...(animeSeries?.results || []).map((item) => ({ ...item, media_type: "tv" as const })),
      ...(cartoonSeries?.results || []).map((item) => ({ ...item, media_type: "tv" as const }))
    ], "tv", 24),
    ...anilistAnimeItems.filter((item) => item.mediaType === "tv"),
    ...currentSeasonAnimeItems
  ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 24);
  const inTheaters = mapList(nowPlaying?.results, "movie", 20);
  const comingSoon = mapList(upcoming?.results, "movie", 20);
  const topSeriesItems = mapList(topSeries?.results, "tv", 20);
  const airingTodayItems = mapList(airingToday?.results, "tv", 20);
  const onTheAirItems = mapList(onTheAir?.results, "tv", 20);
  const topRatedMovies = mapList(topMovies?.results, "movie", 20);
  const topTen = [...trendingItems, ...trendingTodayItems].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 10);
  const currentTv = [...airingTodayItems, ...onTheAirItems, ...topSeriesItems].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 20);
  const topRated = [...topRatedMovies, ...topSeriesItems].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 20);
  const sciFi = [...trendingItems, ...topRatedMovies, ...topSeriesItems].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 20);
  const action = [...inTheaters, ...trendingItems].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index).slice(0, 20);
  const shelves = [
    { id: "top10", title: "Top 10 su ALFAMVIES", eyebrow: "I titoli più visti del momento", description: "I titoli più visti del momento", items: topTen },
    { id: "current-tv", title: "Serie TV in onda e in arrivo", eyebrow: "Nuovi episodi e anteprime in arrivo", description: "Nuovi episodi e anteprime in arrivo", items: currentTv },
    { id: "animation-films", title: "Film d'animazione", eyebrow: "Film animati e anime", description: "Scopri film d'animazione, classici e anime.", items: animationFilms },
    { id: "animation-series", title: "Serie d'animazione", eyebrow: "Serie animate e anime", description: "Scopri serie animate, cartoni e anime.", items: animationSeries },
    { id: "trending", title: "Di tendenza questa settimana", eyebrow: "Cosa si guarda questa settimana", description: "Cosa si guarda questa settimana", items: trendingItems },
    { id: "top-rated", title: "I più votati", eyebrow: "Film acclamati e grandi classici", description: "Film acclamati e grandi classici", items: topRated },
    { id: "sci-fi", title: "Fantascienza e universi futuri", eyebrow: "Odissee spaziali, futuri distopici e realtà alternative", description: "Odissee spaziali, futuri distopici e realtà alternative", items: sciFi },
    { id: "action", title: "Azione ad alta intensità", eyebrow: "Grandi scene, alta tensione e ritmo travolgente", description: "Grandi scene, alta tensione e ritmo travolgente", items: action },
    { id: "anime", title: "Anime popolari", eyebrow: "Anime del momento e preferiti dai fan", description: "Anime del momento e preferiti dai fan", items: anilistAnimeItems.length ? anilistAnimeItems : tmdbAnimeItems },
    { id: "anime-season", title: "In onda questa stagione", eyebrow: "Anime in corso di pubblicazione", description: "Anime indicati come in corso su AniList", items: currentSeasonAnimeItems }
  ].filter((shelf) => shelf.items.length > 0);
  const featuredItems = trendingItems.length ? trendingItems.slice(0, 8) : [...inTheaters.slice(0, 5), ...topSeriesItems.slice(0, 3)];
  return NextResponse.json({
    region,
    configured: tmdbConfigured(),
    featured: featuredItems[0] || comingSoon[0] || null,
    featuredItems,
    shelves
  }, {
    headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600" }
  });
}
