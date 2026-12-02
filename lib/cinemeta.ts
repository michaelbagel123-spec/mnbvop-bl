const BASE_URL = "https://v3-cinemeta.strem.io";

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
      cache: "no-store",
      signal: AbortSignal.timeout(9000)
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

export async function searchCinemetaMovies(query: string, limit = 12): Promise<CinemetaMovie[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];

  const url = new URL(
    BASE_URL + "/catalog/movie/top/search=" + encodeURIComponent(clean) + ".json"
  );
  const data = await requestJson<CinemetaMetaResponse>(url);
  return (data?.metas || [])
    .filter((item) =>
      item.type === "movie" &&
      typeof item.name === "string" &&
      item.name.trim().length > 0 &&
      validImdbId(item.imdb_id || item.id || "")
    )
    .slice(0, Math.max(1, Math.min(limit, 30)));
}

export async function getCinemetaMovie(imdbId: string): Promise<CinemetaMovie | null> {
  if (!validImdbId(imdbId)) return null;
  const url = new URL(BASE_URL + "/meta/movie/" + encodeURIComponent(imdbId) + ".json");
  const data = await requestJson<CinemetaMetaResponse>(url);
  const movie = data?.meta;
  if (!movie || movie.type !== "movie" || !movie.name) return null;
  return movie;
}
