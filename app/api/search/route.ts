import { NextRequest, NextResponse } from "next/server";
import { CinemetaMovie, CinemetaType, searchCinemeta } from "@/lib/cinemeta";
import { searchAniListAnime } from "@/lib/anilist";
import { searchTVMazeShows } from "@/lib/tvmaze";
import { posterUrl, regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { getCategoryCoverage } from "@/lib/streaming/registry";
import { isKoreanTitle } from "@/lib/search-language";
import { createTypoSearchVariants } from "@/lib/search-suggestions";

export const dynamic = "force-dynamic";

type Category = "all" | "movie" | "series" | "anime" | "cartoon" | "documentary" | "live-tv" | "sports" | "music" | "games";
type MediaType = "movie" | "tv" | "live";
type SuggestionCachePayload = { results: Array<{ id: string; title: string; mediaType: MediaType; year: string; overview: string; poster: string | null; rating: number | null; source: "catalogue" }>; category: Category; configured: boolean; mode: "suggest" };
const suggestionCache = new Map<string, { payload: SuggestionCachePayload; expiresAt: number }>();

type SearchItem = {
  id: number;
  title?: string;
  name?: string;
  overview?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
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

function searchAliases(query: string): string[] {
  const clean = query.trim().replace(/\s+/g, " ").slice(0, 100);
  if (!clean) return [];

  const variants = new Map<string, string>();
  const add = (value: string) => {
    const normalized = normalize(value);
    if (normalized && !variants.has(normalized)) variants.set(normalized, value);
  };

  add(clean);
  if (/^the\s+/i.test(clean)) add(clean.replace(/^the\s+/i, ""));

  // Surface the full franchise title while a viewer is still typing its prefix.
  if (/^mira/i.test(clean)) {
    add("Miraculous");
    add("Miraculous: Tales of Ladybug & Cat Noir");
  }

  const normalized = normalize(clean);
  if (!normalized.includes(" ")) {
    // Common singular/plural searches should still find a series whose official
    // title uses "The" and a plural form (for example, Simpson -> The Simpsons).
    if (normalized.length >= 4 && !normalized.endsWith("s")) {
      const plural = normalized + "s";
      add(plural);
      add("The " + plural);
    } else if (
      normalized.length >= 5 &&
      normalized.endsWith("s") &&
      !normalized.endsWith("ss") &&
      !normalized.endsWith("ies") &&
      !["news", "series", "sports", "status"].includes(normalized)
    ) {
      add("The " + normalized);
    }
  }

  return [...variants.values()].slice(0, 3);
}

function relevanceRank(title: string, queries: string[]): number {
  const normalizedTitle = normalize(title);
  let bestRank = 4;
  for (const query of queries) {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) continue;
    if (normalizedTitle === normalizedQuery) return 0;
    if (
      normalizedTitle.startsWith(normalizedQuery + " ") ||
      normalizedTitle.startsWith(normalizedQuery + ":") ||
      normalizedTitle.includes(" " + normalizedQuery + " ") ||
      normalizedTitle.endsWith(" " + normalizedQuery) ||
      normalizedTitle.includes(" " + normalizedQuery + ":")
    ) {
      bestRank = Math.min(bestRank, 1);
    } else if (normalizedTitle.includes(normalizedQuery)) {
      bestRank = Math.min(bestRank, 3);
    }
  }
  return bestRank;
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

function deduplicate<T extends {
  title: string;
  year: string;
  mediaType: MediaType;
  poster?: string | null;
  backdrop?: string | null;
  overview?: string;
}>(items: T[]): T[] {
  const seen = new Map<string, number>();
  const result: T[] = [];
  for (const item of items) {
    const key = normalize(item.title) + "|" + item.year + "|" + item.mediaType;
    const existingIndex = seen.get(key);
    if (existingIndex === undefined) {
      seen.set(key, result.length);
      result.push(item);
      continue;
    }

    // Do not let a poster-less result from one catalogue erase artwork
    // supplied by another matching metadata provider.
    const existing = result[existingIndex];
    result[existingIndex] = {
      ...existing,
      poster: existing.poster || item.poster || null,
      backdrop: existing.backdrop || item.backdrop || null,
      overview: (existing.overview && existing.overview.length > 40)
        ? existing.overview
        : item.overview || existing.overview
    };
  }
  return result;
}

function fromCinemeta(item: CinemetaMovie, expectedType: CinemetaType) {
  const imdbId = item.imdb_id || item.id;
  const mediaType: MediaType = expectedType === "series" ? "tv" : "movie";
  const tmdbId = typeof item.moviedb_id === "number" && Number.isInteger(item.moviedb_id) && item.moviedb_id > 0
    ? item.moviedb_id
    : typeof item.moviedb_id === "string" && /^[1-9][0-9]{0,11}$/.test(item.moviedb_id)
      ? item.moviedb_id
      : null;
  return {
    id: tmdbId
      ? "tmdb:" + mediaType + ":" + tmdbId
      : "cinemeta:" + expectedType + ":" + imdbId,
    source: "catalogue" as const,
    mediaType,
    title: item.name || item.title || "",
    year: item.year ? String(item.year) : item.released?.slice(0, 4) || item.releaseInfo?.slice(0, 4) || "",
    overview: item.description || "Details are available. Tap the title to check in-player playback.",
    poster: item.poster || null,
    backdrop: item.background || null,
    rating: item.imdbRating
      ? Number.isFinite(Number(item.imdbRating)) ? Number(item.imdbRating) : null
      : null
  };
}


function fromTVMaze(item: Awaited<ReturnType<typeof searchTVMazeShows>>[number]) {
  return {
    id: "cinemeta:series:" + item.imdbId,
    source: "catalogue" as const,
    mediaType: "tv" as const,
    title: item.title,
    year: item.year,
    overview: item.overview || "Series details are available.",
    poster: item.poster,
    rating: item.rating
  };
}

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") || "").trim().slice(0, 100);
  const requested = request.nextUrl.searchParams.get("type") || "movie";
  const category: Category = ["all", "movie", "series", "anime", "cartoon", "documentary", "live-tv", "sports", "music", "games"].includes(requested)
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

  // Suggestions use both TMDB and Cinemeta. Cinemeta often returns perfectly
  // valid titles before it has attached a TMDB cross-reference, so do not make
  // autocomplete depend on a numeric TMDB ID.
  if (request.nextUrl.searchParams.get("mode") === "suggest") {
    const region = regionCode();
    const cacheKey = region + "|" + category + "|" + normalize(query);
    const cached = suggestionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(cached.payload, {
        headers: { "Cache-Control": "private, max-age=20, stale-while-revalidate=40" }
      });
    }

    if (["live-tv", "sports"].includes(category)) {
      return NextResponse.json({ results: [], category, configured: tmdbConfigured(), mode: "suggest" });
    }

    const terms = searchAliases(query);
    const suggestionPath = category === "movie" ? "/search/movie"
      : category === "series" ? "/search/tv" : "/search/multi";
    const tmdbSuggestionGroups = await Promise.all(terms.map((term) =>
      tmdbRequest<{ results?: SearchItem[] }>(suggestionPath, {
        query: term,
        include_adult: "false",
        language: "en-US",
        page: "1"
      })
    ));
    // TMDB multi-search can rank a related movie above or instead of a series.
    // Search the TV index independently so series autocomplete is dependable.
    const tmdbSeriesSuggestionGroups = category === "all"
      ? await Promise.all(terms.map((term) =>
          tmdbRequest<{ results?: SearchItem[] }>("/search/tv", {
            query: term,
            include_adult: "false",
            language: "en-US",
            page: "1"
          })
        ))
      : [];
    let rawSuggestions = [
      ...tmdbSuggestionGroups.flatMap((group) => group?.results || []),
      ...tmdbSeriesSuggestionGroups.flatMap((group) => group?.results || [])
        .map((item) => ({ ...item, media_type: "tv" as const }))
    ];

    // Run bounded typo candidates only when the direct lookup misses.
    if (rawSuggestions.length === 0) {
      const typoVariants = createTypoSearchVariants(query, 4);
      if (typoVariants.length) {
        const typoGroups = await Promise.all(typoVariants.map((term) =>
          tmdbRequest<{ results?: SearchItem[] }>(suggestionPath, {
            query: term,
            include_adult: "false",
            language: "en-US",
            page: "1"
          })
        ));
        rawSuggestions = typoGroups.flatMap((group) => group?.results || []);
      }
    }

    const seenSuggestions = new Set<number>();
    const tmdbSuggestionItems = rawSuggestions
      .filter((item) => Number.isInteger(item.id) && !seenSuggestions.has(item.id))
      .filter((item) => {
        seenSuggestions.add(item.id);
        if (isKoreanTitle(item)) return false;
        if (category === "all") return item.media_type === "movie" || item.media_type === "tv";
        if (category === "movie") return item.media_type === "movie" || !item.media_type;
        if (category === "series") return item.media_type === "tv" || !item.media_type;
        return includeInCategory(item, category);
      })
      .filter((item) => Boolean(item.title || item.name))
      .map((item) => {
        const mediaType: MediaType = category === "movie" ? "movie"
          : category === "series" ? "tv"
          : item.media_type === "tv" ? "tv" : "movie";
        const title = item.title || item.name || "";
        return {
          id: "tmdb:" + mediaType + ":" + item.id,
          source: "catalogue" as const,
          mediaType,
          title,
          year: (item.release_date || item.first_air_date || "").slice(0, 4),
          overview: item.overview || "Details are available. Tap the title to check in-player playback.",
          poster: posterUrl(item.poster_path),
          backdrop: posterUrl(item.backdrop_path, "original"),
          rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : null
        };
      });

    const needsCinemetaMovies = ["all", "movie", "anime", "cartoon", "documentary"].includes(category);
    const needsCinemetaSeries = ["all", "series", "anime", "cartoon", "documentary"].includes(category);
    const needsTVMaze = category === "all" || category === "series";
    const [movieGroups, seriesGroups, tvMazeGroups] = await Promise.all([
      needsCinemetaMovies
        ? Promise.all(terms.map((term) => searchCinemeta(
            "movie", term, 18,
            category === "anime" || category === "cartoon" ? "Animation" : undefined
          )))
        : Promise.resolve([]),
      needsCinemetaSeries
        ? Promise.all(terms.map((term) => searchCinemeta(
            "series", term, 18,
            category === "anime" || category === "cartoon" ? "Animation" : undefined
          )))
        : Promise.resolve([]),
      needsTVMaze
        ? Promise.all(terms.map((term) => searchTVMazeShows(term, 12)))
        : Promise.resolve([])
    ]);

    const cinemetaSuggestionItems = [
      ...movieGroups.flat()
        .filter((item) => !isKoreanTitle(item))
        .filter((item) => {
          if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
          if (category === "documentary") return includeCinemetaDocumentary(item);
          return true;
        })
        .map((item) => fromCinemeta(item, "movie")),
      ...seriesGroups.flat()
        .filter((item) => !isKoreanTitle(item))
        .filter((item) => {
          if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
          if (category === "documentary") return includeCinemetaDocumentary(item);
          return true;
        })
        .map((item) => fromCinemeta(item, "series"))
    ];

    const tvMazeSuggestionItems = tvMazeGroups.flat().map(fromTVMaze);
    const results = deduplicate([...tmdbSuggestionItems, ...cinemetaSuggestionItems, ...tvMazeSuggestionItems])
      .sort((a, b) => relevanceRank(a.title, terms) - relevanceRank(b.title, terms))
      .slice(0, Math.max(1, Math.min(8, Number(request.nextUrl.searchParams.get("limit")) || 6)));

    const payload: SuggestionCachePayload = { results, category, configured: tmdbConfigured(), mode: "suggest" };
    if (results.length > 0) {
      suggestionCache.set(cacheKey, { payload, expiresAt: Date.now() + 45_000 });
      while (suggestionCache.size > 300) {
        const oldestKey = suggestionCache.keys().next().value;
        if (!oldestKey) break;
        suggestionCache.delete(oldestKey);
      }
    }
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": results.length
          ? "private, max-age=20, stale-while-revalidate=40"
          : "no-store"
      }
    });
  }

  const needsMovies = category === "all" || category === "movie" || category === "anime" || category === "cartoon" || category === "documentary";
  const needsSeries = category === "all" || !["movie", "live-tv", "sports"].includes(category);
  const needsAnime = category === "anime";
  const needsTVMaze = category === "all" || category === "series";
  const tmdbPath = category === "all" ? "/search/multi"
    : category === "movie" ? "/search/movie"
    : category === "series" ? "/search/tv" : "/search/multi";
  const queryVariants = searchAliases(query);
  const [tmdbGroups, tmdbSeriesGroups, cinemetaMovieGroups, cinemetaSeriesGroups, tvMazeGroups, anilistItems] = await Promise.all([
    ["live-tv", "sports"].includes(category)
      ? Promise.resolve([])
      : Promise.all(queryVariants.map((term) => tmdbRequest<{ results?: SearchItem[] }>(tmdbPath, {
          query: term,
          include_adult: "false",
          language: "en-US",
          region: regionCode(),
          page: "1"
        }))),
    category === "all"
      ? Promise.all(queryVariants.map((term) => tmdbRequest<{ results?: SearchItem[] }>("/search/tv", {
          query: term,
          include_adult: "false",
          language: "en-US",
          region: regionCode(),
          page: "1"
        })))
      : Promise.resolve([]),
    needsMovies
      ? Promise.all(queryVariants.map((term) => searchCinemeta(
          "movie", term, 30,
          category === "anime" || category === "cartoon" ? "Animation" : undefined
        )))
      : Promise.resolve([]),
    needsSeries
      ? Promise.all(queryVariants.map((term) => searchCinemeta(
          "series", term, 30,
          category === "anime" || category === "cartoon" ? "Animation" : undefined
        )))
      : Promise.resolve([]),
    needsTVMaze
      ? Promise.all(queryVariants.map((term) => searchTVMazeShows(term, 24)))
      : Promise.resolve([]),
    needsAnime ? searchAniListAnime(query, 20) : Promise.resolve([])
  ]);
  const tmdbSeriesResults = tmdbSeriesGroups.flatMap((group) => group?.results || [])
    .map((item) => ({ ...item, media_type: "tv" as const }));
  const tmdbResults = [
    ...tmdbGroups.flatMap((group) => group?.results || []),
    ...tmdbSeriesResults
  ];
  const cinemetaMovies = cinemetaMovieGroups.flat();
  const cinemetaSeries = cinemetaSeriesGroups.flat();
  const tvMazeSeries = tvMazeGroups.flat();

  const tmdbItems = tmdbResults
    .filter((item) => !isKoreanTitle(item))
    .filter((item) => category === "all"
      ? item.media_type === "movie" || item.media_type === "tv"
      : category === "movie" || category === "series" || includeInCategory(item, category))
    .filter((item) => Boolean(item.title || item.name))
    .map((item) => {
      const mediaType: MediaType = category === "movie" ? "movie"
        : category === "series" ? "tv"
        : item.media_type === "tv" ? "tv" : "movie";
      const title = item.title || item.name || "";
      return {
        id: "tmdb:" + mediaType + ":" + item.id,
        source: "catalogue" as const,
        mediaType,
        title,
        year: (item.release_date || item.first_air_date || "").slice(0, 4),
        overview: item.overview || "Details are available. Tap the title to check in-player playback.",
        poster: posterUrl(item.poster_path),
        backdrop: posterUrl(item.backdrop_path, "original"),
        rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : null
      };
    });

  const cinemetaItems = [
    ...(needsMovies ? cinemetaMovies.filter((item) => {
      if (isKoreanTitle(item)) return false;
      if (category === "all" || category === "movie") return true;
      if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
      if (category === "documentary") return includeCinemetaDocumentary(item);
      return false;
    }).map((item) => fromCinemeta(item, "movie")) : []),
    ...(needsSeries ? cinemetaSeries.filter((item) => {
      if (isKoreanTitle(item)) return false;
      if (category === "all" || category === "series") return true;
      if (category === "anime" || category === "cartoon") return includeCinemetaAnimation(item, category);
      if (category === "documentary") return includeCinemetaDocumentary(item);
      return false;
    }).map((item) => fromCinemeta(item, "series")) : [])
  ];

  const tvMazeItems = tvMazeSeries.map(fromTVMaze);

  const anilistCatalogueItems = anilistItems.flatMap((item) => {
    const expectedTitle = normalize(item.title);
    const tmdbMatch = tmdbResults.find((candidate) => {
      if (!candidate.id || candidate.media_type !== item.mediaType) return false;
      const candidateTitle = normalize(candidate.title || candidate.name || "");
      if (candidateTitle !== expectedTitle) return false;
      const candidateYear = (candidate.release_date || candidate.first_air_date || "").slice(0, 4);
      if (!item.year || !candidateYear) return true;
      return Math.abs(Number(item.year) - Number(candidateYear)) <= 1;
    });
    if (!tmdbMatch?.id) return [];
    return [{
      id: "tmdb:" + item.mediaType + ":" + tmdbMatch.id,
      source: "catalogue" as const,
      mediaType: item.mediaType,
      title: item.title,
      year: item.year,
      overview: item.overview,
      poster: item.poster,
      backdrop: item.backdrop,
      rating: item.rating
    }];
  });

  const results = deduplicate([...tmdbItems, ...cinemetaItems, ...tvMazeItems, ...anilistCatalogueItems])
    .sort((a, b) => relevanceRank(a.title, queryVariants) - relevanceRank(b.title, queryVariants))
    .slice(0, category === "all" ? 60 : 30);

  return NextResponse.json({
    results,
    category,
    configured: tmdbConfigured(),
    catalogueSources: [
      ...(tmdbResults.length ? ["tmdb"] : []),
      ...(cinemetaMovies.length ? ["cinemeta-movies"] : []),
      ...(cinemetaSeries.length ? ["cinemeta-series"] : []),
      ...(tvMazeSeries.length ? ["tvmaze-series"] : []),
      ...(anilistItems.length ? ["anilist"] : [])
    ],
    region: regionCode(),
    categoryCoverage,
    ...((category === "live-tv" || category === "sports") && results.length === 0
      ? { message: "No authorised partner-feed entries matched this search in region " + regionCode() + "." }
      : {})
  }, {
    // Don't cache an empty result set; a temporary upstream failure must not
    // hide real titles for the CDN's cache window.
    headers: {
      "Cache-Control": results.length
        ? "public, s-maxage=60, stale-while-revalidate=240"
        : "no-store"
    }
  });
}
