const BASE_URL = "https://v3-cinemeta.strem.io";

export type CinemetaType = "movie" | "series";

export type CinemetaMovie = {
  id: string;
  imdb_id?: string;
  name?: string;
  title?: string;
  type?: string;
  year?: string | number;
  released?: string;
  description?: string;
  poster?: string;
  background?: string;
  imdbRating?: string | number;
  moviedb_id?: number;
  runtime?: string;
  genres?: string[];
  country?: string[];
  language?: string;
};

export type CinemetaMetaResponse = {
  meta?: CinemetaMovie;
  metas?: CinemetaMovie[];
};

async function requestJson<T>(url: URL): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      redirect: "follow",
      cache: "force-cache",
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function validImdbId(value: string): boolean {
  return /^tt\d{5,12}$/.test(value);
}

export async function searchCinemeta(
  type: CinemetaType,
  query: string,
  limit = 12,
  genre?: string
): Promise<CinemetaMovie[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];

  const extras = [
    ...(genre ? ["genre=" + encodeURIComponent(genre)] : []),
    "search=" + encodeURIComponent(clean)
  ].join("/");
  const url = new URL(BASE_URL + "/catalog/" + type + "/top/" + extras + ".json");
  const data = await requestJson<CinemetaMetaResponse>(url);
  return (data?.metas || [])
    .filter((item) =>
      item.type === type &&
      typeof item.name === "string" &&
      item.name.trim().length > 0 &&
      validImdbId(item.imdb_id || item.id || "")
    )
    .slice(0, Math.max(1, Math.min(limit, 30)));
}

export async function getCinemetaTop(type: CinemetaType, limit = 20): Promise<CinemetaMovie[]> {
  const url = new URL(BASE_URL + "/catalog/" + type + "/top.json");
  const data = await requestJson<CinemetaMetaResponse>(url);
  return (data?.metas || [])
    .filter((item) =>
      item.type === type &&
      typeof item.name === "string" &&
      item.name.trim().length > 0 &&
      validImdbId(item.imdb_id || item.id || "")
    )
    .slice(0, Math.max(1, Math.min(limit, 30)));
}

export async function getCinemetaItem(type: CinemetaType, imdbId: string): Promise<CinemetaMovie | null> {
  if (!validImdbId(imdbId)) return null;
  const url = new URL(BASE_URL + "/meta/" + type + "/" + encodeURIComponent(imdbId) + ".json");
  const data = await requestJson<CinemetaMetaResponse>(url);
  const item = data?.meta;
  if (!item || item.type !== type || !item.name) return null;
  return item;
}

// Kept as wrappers for existing callers and older bookmarked IDs.
export function searchCinemetaMovies(query: string, limit = 12): Promise<CinemetaMovie[]> {
  return searchCinemeta("movie", query, limit);
}

export function getCinemetaMovie(imdbId: string): Promise<CinemetaMovie | null> {
  return getCinemetaItem("movie", imdbId);
}


/**
 * Returns a dedicated genre catalogue without requiring a text search.
 * Cinemeta exposes separate movie and series feeds for the Animation genre.
 */
export async function getCinemetaGenre(
  type: CinemetaType,
  genre: string,
  limit = 24
): Promise<CinemetaMovie[]> {
  const cleanGenre = genre.trim().slice(0, 50);
  if (!cleanGenre) return [];

  const url = new URL(
    BASE_URL + "/catalog/" + type + "/top/genre=" + encodeURIComponent(cleanGenre) + ".json"
  );
  const data = await requestJson<CinemetaMetaResponse>(url);
  return (data?.metas || [])
    .filter((item) =>
      item.type === type &&
      typeof item.name === "string" &&
      item.name.trim().length > 0 &&
      validImdbId(item.imdb_id || item.id || "")
    )
    .slice(0, Math.max(1, Math.min(limit, 30)));
}
