import { NextRequest, NextResponse } from "next/server";
import { CinemetaMovie, CinemetaType, searchCinemeta } from "@/lib/cinemeta";
import { searchAniListAnime } from "@/lib/anilist";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { searchPlayableCatalogue } from "@/lib/streaming/adapters";
import { getCategoryCoverage } from "@/lib/streaming/registry";

export const dynamic = "force-dynamic";

type Category = "movie" | "series" | "anime" | "cartoon" | "documentary" | "live-tv" | "sports" | "music" | "games";
type MediaType = "movie" | "tv" | "live";
type SearchItem = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  vote_average?: number;
  media_type?: MediaType;
  genre_ids?: number[];
  original_language?: string;
  origin_country?: string[];
};

function normalize(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isJapanese(item: SearchItem | CinemetaMovie): boolean {
  const tmdbItem = item as SearchItem;
  const cinemetaItem = item as CinemetaMovie;
  const language = typeof tmdbItem.id === "number" ? tmdbItem.original_language : cinemetaItem.language;
  const countries = typeof tmdbItem.id === "number" ? tmdbItem.origin_country : cinemetaItem.country;
  return language?.toLowerCase() === "ja" ||
    Boolean(countries?.some((country) => /^(jp|jpn|japan)$/i.test(country)));
}

function isAnimated(item: SearchItem | CinemetaMovie): boolean {
  const tmdbItem = item as SearchItem;
  const cinemetaItem = item as CinemetaMovie;
  const genres = typeof tmdbItem.id === "number" ? tmdbItem.genre_ids : cinemetaItem.genres;
  return Boolean(genres?.some((genre) =>
    typeof genre === "number" ? genre === 16 : /animation|anime/i.test(genre)
  ));
}

function hasOriginInfo(item: CinemetaMovie): boolean {
  return Boolean(item.language || item.country?.length);
}

function includeCinemetaAnimation(item: CinemetaMovie, category: "anime" | "cartoon"): boolean {
  // The Cinemeta catalogue request itself is genre-filtered. Some preview objects omit
  // country/language, so keep those results rather than returning an empty anime shelf.
  if (item.genres?.length && !item.genres.some((genre) => /animation|anime/i.test(genre))) return false;
  if (category === "anime") return isJapanese(item) || !hasOriginInfo(item);
  return !isJapanese(item);
}

function includeInCategory(item: SearchItem, category: Category): boolean {
  if (category === "movie") return item.media_type === "movie";
  if (category === "series") return item.media_type === "tv";
  if (category === "anime") return isAnimated(item) && isJapanese(item);
  if (category === "cartoon") return isAnimated(item) && !isJapanese(item);
  if (category === "documentary") return Boolean(item.genre_ids?.includes(99));
  return false;
}

function includeCinemetaDocumentary(item: CinemetaMovie): boolean {
  return Boolean(item.genres?.some((genre) => /documentary/i.test(genre)));
}

function deduplicate<T extends { title: string; year: string; mediaType: MediaType }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = normalize(item.title) + "|" + item.year + "|" + item.mediaType;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function fromCinemeta(item: CinemetaMovie, expectedType: CinemetaType) {
  const imdbId = item.imdb_id || item.id;
  const mediaType: MediaType = expectedType === "series" ? "tv" : "movie";
  return {
    id: "cinemeta:" + expectedType + ":" + imdbId,
    source: "catalogue" as const,
    mediaType,
    title: item.name || item.title || "",
    year: item.year ? String(item.year) : item.released?.slice(0, 4) || "",
    overview: item.description || "Details are available. Tap the title to check in-player playback.",
    poster: item.poster || null,
    rating: item.imdbRating
      ? Number.isFinite(Number(item.imdbRating)) ? Number(item.imdbRating) : null
      : null
  };
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  const requested = request.nextUrl.searchParams.get("type") || "movie";
  const category: Category = ["movie", "series", "anime", "cartoon", "documentary", "live-tv", "sports", "music", "games"].includes(requested)
    ? requested as Category
    : "movie";
  const categoryCoverage = getCategoryCoverage().find((entry) => entry.id === category);

  if (["music", "games"].includes(category)) {
    return NextResponse.json({
      results: [],
      category,
      configured: tmdbConfigured(),
      catalogueSources: [],
      categoryCoverage,
      message: categoryCoverage?.summary || "A category-specific provider is not connected yet."
    }, { headers: { "Cache-Control": "no-store" } });
  }

  if (!query) {
    return NextResponse.json({
      results: [],
      category,
      configured: tmdbConfigured(),
      catalogueSources: ["tmdb", "cinemeta", "anilist", "wikimedia-commons"],
      categoryCoverage
    });
  }

  const needsMovies = category === "movie" || category === "anime" || category === "cartoon" || category === "documentary";
  const needsSeries = !["movie", "live-tv", "sports"].includes(category);
  const tmdbPath = category === "movie" ? "/search/movie"
    : category === "series" ? "/search/tv" : "/search/multi";
  const [tmdb, cinemetaMovies, cinemetaSeries, playableSources, anilistItems] = await Promise.all([
    ["live-tv", "sports"].includes(category) ? Promise.resolve(null) : tmdbRequest<{ results?: SearchItem[] }>(tmdbPath, {
      query,
      include_adult: "false",
      language: "en-US",
      region: regionCode(),
      page: "1"
    }),
    needsMovies ? searchCinemeta("movie", query, 14, category === "anime" || category === "cartoon" ? "Animation" : undefined) : Promise.resolve([]),
    needsSeries ? searchCinemeta("series", query, 14, category === "anime" || category === "cartoon" ? "Animation" : undefined) : Promise.resolve([]),
    searchPlayableCatalogue(query, category, 8),
    category === "anime" ? searchAniListAnime(query, 14) : Promise.resolve([])
  ]);

  const tmdbItems = (tmdb?.results || [])
    .filter((item) => category === "movie" || category === "series" || includeInCategory(item, category))
    .filter((item) => Boolean(item.title || item.name))
    .map((item) => {
      const mediaType: MediaType = category === "movie" ? "movie"
        : category === "series" ? "tv"
        : item.media_type || "movie";
      const title = item.title || item.name || "";
      return {
        id: "tmdb:" + mediaType + ":" + item.id,
        source: "catalogue" as const,
        mediaType,
        title,
        year: (item.release_date || item.first_air_date || "").slice(0, 4),
        overview: item.overview || "Details are available. Tap the title to check in-player playback.",
        poster: posterUrl(item.poster_path),
        rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : null
      };
    });

  const cinemetaItems = [
    ...(needsMovies ? cinemetaMovies.filter((item) => {
      if (category === "movie") return true;
      if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
      if (category === "documentary") return includeCinemetaDocumentary(item);
      return false;
    }).map((item) => fromCinemeta(item, "movie")) : []),
    ...(needsSeries ? cinemetaSeries.filter((item) => {
      if (category === "series") return true;
      if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
      if (category === "documentary") return includeCinemetaDocumentary(item);
      return false;
    }).map((item) => fromCinemeta(item, "series")) : [])
  ];

  const anilistCatalogueItems = anilistItems.map((item) => ({
    id: "anilist:" + item.id,
    source: "catalogue" as const,
    mediaType: item.mediaType,
    title: item.title,
    year: item.year,
    overview: item.overview,
    poster: item.poster,
    rating: item.rating
  }));

  const streamingItems = playableSources.map((item) => ({
    id: item.id,
    source: item.providerId === "vimeo-ott" ? "vimeo" as const
      : item.providerId === "wikimedia-commons" ? "commons" as const : "partner" as const,
    mediaType: item.mediaType === "live" ? "live" as const : item.mediaType === "tv" ? "tv" as const : "movie" as const,
    title: item.title,
    year: item.year,
    overview: item.overview,
    poster: item.poster,
    rating: null,
    directAvailable: item.playbackAvailable
  }));

  const results = deduplicate([...streamingItems, ...tmdbItems, ...cinemetaItems, ...anilistCatalogueItems]).slice(0, 30);

  return NextResponse.json({
    results,
    category,
    configured: tmdbConfigured(),
    catalogueSources: [
      ...(tmdb?.results?.length ? ["tmdb"] : []),
      ...(cinemetaMovies.length ? ["cinemeta-movies"] : []),
      ...(cinemetaSeries.length ? ["cinemeta-series"] : []),
      ...(playableSources.some((item) => item.providerId === "wikimedia-commons") ? ["wikimedia-commons"] : []),
      ...(playableSources.some((item) => item.providerId === "vimeo-ott") ? ["vimeo-ott"] : []),
      ...(playableSources.some((item) => item.providerId === "partner-feed") ? ["authorised-partner-feed"] : []),
      ...(anilistItems.length ? ["anilist"] : [])
    ],
    region: regionCode(),
    categoryCoverage,
    ...((category === "live-tv" || category === "sports") && results.length === 0
      ? { message: "No authorised partner-feed entries matched this search in region " + regionCode() + "." }
      : {})
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
