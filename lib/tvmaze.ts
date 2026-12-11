export type TVMazeShowSearchResult = {
  id: number;
  imdbId: string;
  title: string;
  year: string;
  overview: string;
  poster: string | null;
  rating: number | null;
};

type TVMazeShow = {
  id?: number;
  name?: string;
  premiered?: string | null;
  summary?: string | null;
  image?: { medium?: string | null; original?: string | null } | null;
  rating?: { average?: number | null } | null;
  externals?: { imdb?: string | null } | null;
};

type TVMazeSearchEntry = {
  show?: TVMazeShow;
};

function stripHtml(value: string): string {
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 900);
}

/**
 * Keyless secondary series index. It complements Cinemeta/TMDB rather than
 * replacing them; IMDb IDs keep selected titles compatible with the existing
 * metadata-to-player lookup.
 */
export async function searchTVMazeShows(query: string, limit = 16): Promise<TVMazeShowSearchResult[]> {
  const clean = query.trim().slice(0, 100);
  if (!clean) return [];

  const url = new URL("https://api.tvmaze.com/search/shows");
  url.searchParams.set("q", clean);

  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "force-cache",
      next: { revalidate: 900 },
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return [];

    const entries = await response.json() as TVMazeSearchEntry[];
    const seen = new Set<string>();
    return (Array.isArray(entries) ? entries : [])
      .flatMap((entry) => {
        const show = entry?.show;
        const imdbId = show?.externals?.imdb?.trim() || "";
        if (!show || !Number.isInteger(show.id) || !show.name?.trim() ||
          !/^tt\d{5,12}$/.test(imdbId) || seen.has(imdbId)) return [];
        seen.add(imdbId);
        const score = show.rating?.average;
        return [{
          id: show.id as number,
          imdbId,
          title: show.name.trim(),
          year: show.premiered?.slice(0, 4) || "",
          overview: show.summary ? stripHtml(show.summary) : "Series details are available.",
          poster: show.image?.original || show.image?.medium || null,
          rating: typeof score === "number" && Number.isFinite(score) ? score : null
        }];
      })
      .slice(0, Math.max(1, Math.min(limit, 30)));
  } catch {
    return [];
  }
}
