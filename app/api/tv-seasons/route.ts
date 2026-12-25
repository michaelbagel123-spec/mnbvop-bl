import { NextRequest, NextResponse } from "next/server";
import { getCinemetaItem, searchCinemeta, validImdbId } from "@/lib/cinemeta";
import { getAniListAnime } from "@/lib/anilist";
import { tmdbConfigured, tmdbRequest } from "@/lib/tmdb";

export const dynamic = "force-dynamic";

type TmdbSeason = { season_number?: number; episode_count?: number };
type TmdbTvDetails = { seasons?: TmdbSeason[] };
type CinemetaVideo = { season?: number; episode?: number };
type CinemetaMetaWithVideos = { videos?: CinemetaVideo[] };

export async function GET(request: NextRequest) {
  const id = (request.nextUrl.searchParams.get("id") || "").slice(0, 160);
  const type = request.nextUrl.searchParams.get("type") === "tv" ? "tv" : "";
  let tmdbId: number | null = null;
  let videos: CinemetaVideo[] = [];

  const tmdbMatch = /^tmdb:(?:(?:tv):)?(\d+)$/.exec(id);
  const cinemetaMatch = /^cinemeta:(?:series:)?(tt\d{5,12})$/.exec(id);
  const anilistMatch = /^anilist:(\d+)$/.exec(id);
  if (type !== "tv") {
    return NextResponse.json({ seasons: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  if (tmdbMatch) tmdbId = Number(tmdbMatch[1]);
  if (cinemetaMatch && validImdbId(cinemetaMatch[1])) {
    const item = await getCinemetaItem("series", cinemetaMatch[1]);
    if (item?.moviedb_id) tmdbId = item.moviedb_id;
    const url = new URL("https://v3-cinemeta.strem.io/meta/series/" + encodeURIComponent(cinemetaMatch[1]) + ".json");
    try {
      const response = await fetch(url, { headers: { accept: "application/json" }, cache: "force-cache", next: { revalidate: 900 }, signal: AbortSignal.timeout(6000) });
      if (response.ok) {
        const data = await response.json() as { meta?: CinemetaMetaWithVideos };
        videos = data.meta?.videos || [];
      }
    } catch { /* TMDB metadata may still be available. */ }
  }

  if (anilistMatch) {
    const anime = await getAniListAnime(Number(anilistMatch[1]));
    if (anime?.mediaType === "tv") {
      const candidates = await searchCinemeta("series", anime.title, 24);
      const expected = anime.title.toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
      const match = candidates.find((candidate) => {
        const title = (candidate.name || candidate.title || "").toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
        const year = candidate.year ? String(candidate.year) : candidate.released?.slice(0, 4) || "";
        return title === expected && (!anime.year || !year || Math.abs(Number(anime.year) - Number(year)) <= 1);
      });
      const imdbId = match?.imdb_id || match?.id || "";
      if (validImdbId(imdbId)) {
        const url = new URL("https://v3-cinemeta.strem.io/meta/series/" + encodeURIComponent(imdbId) + ".json");
        try {
          const response = await fetch(url, { headers: { accept: "application/json" }, cache: "force-cache", next: { revalidate: 900 }, signal: AbortSignal.timeout(6000) });
          if (response.ok) {
            const data = await response.json() as { meta?: CinemetaMetaWithVideos };
            videos = data.meta?.videos || [];
          }
        } catch { /* AniList titles may not have a matching episodic feed. */ }
        if (match?.moviedb_id) tmdbId = match.moviedb_id;
      }
    }
  }

  if (tmdbId && Number.isSafeInteger(tmdbId) && tmdbId > 0 && tmdbConfigured()) {
    const details = await tmdbRequest<TmdbTvDetails>("/tv/" + tmdbId, { language: "en-US" });
    const seasons = (details?.seasons || [])
      .filter((season) => Number.isInteger(season.season_number) && (season.season_number || 0) > 0 && Number.isInteger(season.episode_count) && (season.episode_count || 0) > 0)
      .map((season) => ({ seasonNumber: season.season_number as number, episodeCount: season.episode_count as number }));
    if (seasons.length) return NextResponse.json({ seasons }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
  }

  const grouped = new Map<number, number>();
  for (const video of videos) {
    const season = Number(video.season);
    const episode = Number(video.episode);
    if (Number.isInteger(season) && season > 0 && Number.isInteger(episode) && episode > 0) {
      grouped.set(season, Math.max(grouped.get(season) || 0, episode));
    }
  }
  const seasons = [...grouped.entries()].sort((a, b) => a[0] - b[0])
    .map(([seasonNumber, episodeCount]) => ({ seasonNumber, episodeCount }));
  return NextResponse.json({ seasons }, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
}
