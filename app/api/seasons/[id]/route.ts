import { NextResponse } from "next/server";
import { tmdbConfigured, tmdbRequest } from "@/lib/tmdb";

type TmdbSeason = {
  season_number: number;
  name?: string;
  episode_count?: number;
};

type TmdbTvDetails = {
  seasons?: TmdbSeason[];
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^\d{1,12}$/.test(id)) {
    return NextResponse.json({ error: "Invalid TV title ID" }, { status: 400 });
  }
  if (!tmdbConfigured()) {
    return NextResponse.json({ error: "Season metadata is not configured" }, { status: 503 });
  }

  const details = await tmdbRequest<TmdbTvDetails>("/tv/" + id, { language: "en-US" });
  if (!details) {
    return NextResponse.json({ error: "Season metadata is unavailable" }, { status: 502 });
  }

  const seasons = (details.seasons || [])
    .filter((season) => Number.isInteger(season.season_number) && season.season_number > 0 && (season.episode_count || 0) > 0)
    .map((season) => ({
      season_number: season.season_number,
      name: season.name || (season.season_number === 0 ? "Specials" : "Season " + season.season_number),
      episode_count: Math.min(999, Math.max(0, season.episode_count || 0))
    }));

  return NextResponse.json({ seasons }, {
    headers: { "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=86400" }
  });
}
