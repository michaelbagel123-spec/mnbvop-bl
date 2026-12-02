import { regionCode } from "@/lib/tmdb";

type VimeoThumbnail = {
  small?: string;
  medium?: string;
  large?: string;
  source?: string;
};

type VimeoVideo = {
  id: number;
  title?: string;
  description?: string;
  status?: string;
  plans?: string[];
  thumbnail?: VimeoThumbnail;
  metadata?: {
    release_year?: number | string;
    movie_name?: string;
  };
  geo_available?: string | null;
  geo_unavailable?: string | null;
};

type VimeoVideosResponse = {
  _embedded?: { videos?: VimeoVideo[] };
  total?: number;
};

export type VimeoPublicFilm = {
  id: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  embedUrl: string;
  source: "vimeo";
};

function apiKey(): string | null {
  const value = (process.env.VIMEO_OTT_API_KEY || "").trim();
  return value || null;
}

function authHeader(key: string): string {
  return "Basic " + Buffer.from(key + ":", "utf8").toString("base64");
}

function isPublicAndReady(video: VimeoVideo): boolean {
  return video.status === "uploaded" &&
    Array.isArray(video.plans) &&
    video.plans.includes("public");
}

function isAvailableInRegion(video: VimeoVideo): boolean {
  const region = regionCode();
  const allowed = (video.geo_available || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
  const blocked = (video.geo_unavailable || "").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(region)) return false;
  return !blocked.includes(region);
}

function asFilm(video: VimeoVideo): VimeoPublicFilm | null {
  if (!Number.isInteger(video.id) || video.id <= 0 || !video.title || !isPublicAndReady(video) || !isAvailableInRegion(video)) {
    return null;
  }

  return {
    id: "vimeo:" + video.id,
    title: video.title,
    year: video.metadata?.release_year ? String(video.metadata.release_year) : "",
    overview: video.description || "Available from the connected Vimeo OTT catalogue.",
    poster: video.thumbnail?.large || video.thumbnail?.medium || video.thumbnail?.source || null,
    embedUrl: "https://embed.vhx.tv/videos/" + video.id,
    source: "vimeo"
  };
}

async function vimeoRequest<T>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  const key = apiKey();
  if (!key) return null;

  const url = new URL("https://api.vhx.tv" + path);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);

  try {
    const response = await fetch(url, {
      headers: {
        Authorization: authHeader(key),
        accept: "application/json"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export function vimeoOttConfigured(): boolean {
  return Boolean(apiKey());
}

export async function searchVimeoPublicFilms(query: string, limit = 8): Promise<VimeoPublicFilm[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean || !apiKey()) return [];

  const data = await vimeoRequest<VimeoVideosResponse>("/videos", {
    query: clean,
    plan: "public",
    per_page: String(Math.max(1, Math.min(limit * 3, 50))),
    sort: "plays"
  });

  return (data?._embedded?.videos || [])
    .map(asFilm)
    .filter((film): film is VimeoPublicFilm => film !== null)
    .slice(0, limit);
}

export async function getVimeoPublicFilm(videoId: string): Promise<VimeoPublicFilm | null> {
  if (!/^\d{1,12}$/.test(videoId)) return null;
  const data = await vimeoRequest<VimeoVideo>("/videos/" + videoId);
  return data ? asFilm(data) : null;
}

export async function findVimeoPublicFilm(title: string, year = ""): Promise<VimeoPublicFilm | null> {
  const matches = await searchVimeoPublicFilms(title, 12);
  const normalize = (value: string) => value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const expected = normalize(title);
  return matches.find((film) => {
    const candidate = normalize(film.title);
    const titleMatch = candidate === expected ||
      candidate.startsWith(expected + " ") ||
      candidate.includes(" " + expected + " ");
    if (!titleMatch) return false;
    if (!year || !film.year) return true;
    const a = Number(year);
    const b = Number(film.year);
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1;
  }) || null;
}
