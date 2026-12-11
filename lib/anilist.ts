type AniListMedia = {
  id: number;
  isAdult?: boolean;
  format?: string | null;
  title?: {
    english?: string | null;
    romaji?: string | null;
    native?: string | null;
  } | null;
  description?: string | null;
  seasonYear?: number | null;
  startDate?: { year?: number | null } | null;
  coverImage?: { large?: string | null; extraLarge?: string | null } | null;
  bannerImage?: string | null;
  averageScore?: number | null;
};

export type AniListAnimeItem = {
  id: number;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  backdrop: string | null;
  rating: number | null;
  mediaType: "movie" | "tv";
};

type AniListPageData = {
  Page?: {
    media?: AniListMedia[];
  };
};

type AniListMediaData = {
  Media?: AniListMedia | null;
};

type AniListPayload<T> = {
  data?: T;
  errors?: Array<{ message?: string }>;
};

const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;
const responseCache = new Map<string, { expiresAt: number; value: unknown }>();
const inflightRequests = new Map<string, Promise<unknown>>();

const MEDIA_FIELDS = [
  "id",
  "isAdult",
  "format",
  "title { english romaji native }",
  "description(asHtml: false)",
  "seasonYear",
  "startDate { year }",
  "coverImage { large extraLarge }",
  "bannerImage",
  "averageScore"
].join("\n");

async function requestAniList<T>(
  query: string,
  variables: Record<string, string | number>,
  ttlMs = CACHE_TTL_MS
): Promise<T | null> {
  const key = JSON.stringify({ query, variables });
  const cached = responseCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value as T;

  const pending = inflightRequests.get(key);
  if (pending) return pending as Promise<T | null>;

  const request = (async (): Promise<T | null> => {
    try {
      const response = await fetch(ANILIST_ENDPOINT, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json"
        },
        body: JSON.stringify({ query, variables }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) return null;

      const payload = await response.json() as AniListPayload<T>;
      if (!payload.data) return null;

      responseCache.set(key, {
        expiresAt: Date.now() + ttlMs,
        value: payload.data
      });
      while (responseCache.size > MAX_CACHE_ENTRIES) {
        const oldestKey = responseCache.keys().next().value;
        if (!oldestKey) break;
        responseCache.delete(oldestKey);
      }
      return payload.data;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, request);
  return request;
}

function safeImageUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function plainDescription(value?: string | null): string {
  return (value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[\x60*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

function mapAniListMedia(media: AniListMedia | null | undefined): AniListAnimeItem | null {
  if (!media || !Number.isInteger(media.id) || media.id <= 0 || media.isAdult) return null;
  const title = media.title?.english?.trim() || media.title?.romaji?.trim() || media.title?.native?.trim();
  if (!title) return null;

  const yearValue = media.startDate?.year || media.seasonYear;
  const score = typeof media.averageScore === "number" && media.averageScore > 0
    ? Math.round((media.averageScore / 10) * 10) / 10
    : null;

  return {
    id: media.id,
    title,
    year: yearValue ? String(yearValue) : "",
    overview: plainDescription(media.description) || "Anime metadata from AniList. A verified in-player source may not be available.",
    poster: safeImageUrl(media.coverImage?.extraLarge || media.coverImage?.large),
    backdrop: safeImageUrl(media.bannerImage),
    rating: score,
    mediaType: media.format === "MOVIE" ? "movie" : "tv"
  };
}

const SEARCH_QUERY = [
  "query AlfamviesAnimeSearch($search: String!, $page: Int!, $perPage: Int!) {",
  "  Page(page: $page, perPage: $perPage) {",
  "    media(search: $search, type: ANIME, sort: SEARCH_MATCH, isAdult: false) {",
  MEDIA_FIELDS,
  "    }",
  "  }",
  "}"
].join("\n");

const TRENDING_QUERY = [
  "query AlfamviesTrendingAnime($page: Int!, $perPage: Int!) {",
  "  Page(page: $page, perPage: $perPage) {",
  "    media(type: ANIME, sort: TRENDING_DESC, isAdult: false) {",
  MEDIA_FIELDS,
  "    }",
  "  }",
  "}"
].join("\n");

const SEASONAL_QUERY = [
  "query AlfamviesSeasonalAnime($season: MediaSeason!, $seasonYear: Int!, $page: Int!, $perPage: Int!) {",
  "  Page(page: $page, perPage: $perPage) {",
  "    media(type: ANIME, season: $season, seasonYear: $seasonYear, status: RELEASING, sort: POPULARITY_DESC, isAdult: false) {",
  MEDIA_FIELDS,
  "    }",
  "  }",
  "}"
].join("\n");

const DETAIL_QUERY = [
  "query AlfamviesAnimeDetail($id: Int!) {",
  "  Media(id: $id, type: ANIME) {",
  MEDIA_FIELDS,
  "  }",
  "}"
].join("\n");

export async function searchAniListAnime(
  query: string,
  limit = 14
): Promise<AniListAnimeItem[]> {
  const clean = query.trim().slice(0, 100);
  if (clean.length < 2) return [];
  const perPage = Math.max(1, Math.min(20, Math.trunc(limit) || 14));
  const data = await requestAniList<AniListPageData>(SEARCH_QUERY, {
    search: clean,
    page: 1,
    perPage
  }, 60 * 1000);
  return (data?.Page?.media || [])
    .map(mapAniListMedia)
    .filter((item): item is AniListAnimeItem => Boolean(item));
}

export async function getAniListTrendingAnime(limit = 18): Promise<AniListAnimeItem[]> {
  const perPage = Math.max(1, Math.min(30, Math.trunc(limit) || 18));
  const data = await requestAniList<AniListPageData>(TRENDING_QUERY, {
    page: 1,
    perPage
  });
  return (data?.Page?.media || [])
    .map(mapAniListMedia)
    .filter((item): item is AniListAnimeItem => Boolean(item));
}

export async function getAniListSeasonalAnime(limit = 18): Promise<AniListAnimeItem[]> {
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const calendarYear = now.getUTCFullYear();
  // AniList's Winter season includes late-December releases from the preceding year.
  const season = month === 12 || month <= 3
    ? "WINTER"
    : month <= 6 ? "SPRING" : month <= 9 ? "SUMMER" : "FALL";
  const seasonYear = month === 12 ? calendarYear + 1 : calendarYear;
  const perPage = Math.max(1, Math.min(30, Math.trunc(limit) || 18));
  const data = await requestAniList<AniListPageData>(SEASONAL_QUERY, {
    season,
    seasonYear,
    page: 1,
    perPage
  }, 10 * 60 * 1000);
  return (data?.Page?.media || [])
    .map(mapAniListMedia)
    .filter((item): item is AniListAnimeItem => Boolean(item));
}

export async function getAniListAnime(id: number): Promise<AniListAnimeItem | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const data = await requestAniList<AniListMediaData>(DETAIL_QUERY, { id });
  return mapAniListMedia(data?.Media);
}
