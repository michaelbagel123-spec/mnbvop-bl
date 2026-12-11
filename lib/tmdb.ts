const API_BASE = "https://api.themoviedb.org/3";

export type TmdbMovie = {
  id: number;
  title: string;
  overview?: string;
  release_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
};

export type WatchProvider = {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number;
};

export type ProviderRegion = {
  link?: string;
  flatrate?: WatchProvider[];
  free?: WatchProvider[];
  ads?: WatchProvider[];
  rent?: WatchProvider[];
  buy?: WatchProvider[];
};

export function tmdbConfigured(): boolean {
  return Boolean(process.env.TMDB_READ_ACCESS_TOKEN?.trim() || process.env.TMDB_API_KEY?.trim());
}

export async function tmdbRequest<T>(
  path: string,
  params: Record<string, string> = {}
): Promise<T | null> {
  const accessToken = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
  const apiKey = process.env.TMDB_API_KEY?.trim();
  if (!accessToken && !apiKey) return null;

  const url = new URL(API_BASE + path);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  const headers = new Headers({ accept: "application/json" });
  if (accessToken) headers.set("Authorization", "Bearer " + accessToken);
  else if (apiKey) url.searchParams.set("api_key", apiKey);

  try {
    const response = await fetch(url, {
      headers,
      cache: "force-cache",
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function posterUrl(path?: string | null, width = "w342"): string | null {
  return path ? "https://image.tmdb.org/t/p/" + width + path : null;
}

export function regionCode(): string {
  const region = (process.env.STREAMING_REGION || "IT").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(region) ? region : "IT";
}
