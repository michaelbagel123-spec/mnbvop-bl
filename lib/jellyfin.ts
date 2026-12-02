type JellyfinItem = {
  Id: string;
  Name: string;
  ProductionYear?: number;
  Overview?: string;
  ImageTags?: { Primary?: string };
  RunTimeTicks?: number;
};

type JellyfinItemsResponse = {
  Items?: JellyfinItem[];
};

export type JellyfinMovie = {
  id: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  source: "jellyfin";
  rating: null;
};

function config() {
  const base = (process.env.JELLYFIN_BASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.JELLYFIN_API_KEY || "").trim();
  const userId = (process.env.JELLYFIN_USER_ID || "").trim();
  if (!base || !apiKey || !userId) return null;

  try {
    const url = new URL(base);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return null;
    return { base: url.toString().replace(/\/$/, ""), apiKey, userId };
  } catch {
    return null;
  }
}

export function jellyfinConfigured(): boolean {
  return config() !== null;
}

function safeItemId(value: string): boolean {
  return /^[a-f0-9-]{20,40}$/i.test(value);
}

export async function searchJellyfinMovies(query: string, limit = 8): Promise<JellyfinMovie[]> {
  const settings = config();
  const term = query.trim().slice(0, 100);
  if (!settings || !term) return [];

  const url = new URL(settings.base + "/Users/" + encodeURIComponent(settings.userId) + "/Items");
  url.searchParams.set("SearchTerm", term);
  url.searchParams.set("IncludeItemTypes", "Movie");
  url.searchParams.set("Recursive", "true");
  url.searchParams.set("Limit", String(Math.max(1, Math.min(limit, 20))));
  url.searchParams.set("Fields", "Overview,ProductionYear,ImageTags,RunTimeTicks");

  try {
    const response = await fetch(url, {
      headers: {
        "X-Emby-Token": settings.apiKey,
        accept: "application/json"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return [];

    const data = await response.json() as JellyfinItemsResponse;
    return (data.Items || [])
      .filter((item) => safeItemId(item.Id) && Boolean(item.Name))
      .map((item) => ({
        id: "jellyfin:" + item.Id,
        title: item.Name,
        year: item.ProductionYear ? String(item.ProductionYear) : "",
        overview: item.Overview || "From your connected media library.",
        poster: item.ImageTags?.Primary ? "/api/jellyfin/image/" + item.Id : null,
        source: "jellyfin" as const,
        rating: null
      }));
  } catch {
    return [];
  }
}

export function jellyfinItemId(value: string): string | null {
  return safeItemId(value) ? value : null;
}

export function jellyfinProxyConfig() {
  return config();
}
