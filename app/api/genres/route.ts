import { NextResponse } from "next/server";
import { tmdbConfigured, tmdbRequest } from "@/lib/tmdb";

export const revalidate = 86400;

type TmdbGenre = { id: number; name: string };

export async function GET() {
  const data = await tmdbRequest<{ genres?: TmdbGenre[] }>("/genre/movie/list", {
    language: "en-US"
  });

  return NextResponse.json({
    genres: Array.isArray(data?.genres) ? data.genres : [],
    configured: tmdbConfigured(),
    message: tmdbConfigured()
      ? data ? "" : "TMDB is configured, but the genre list is temporarily unavailable."
      : "Connect the existing TMDB server token or API key to enable movie genre browsing. Other ALFAMVIES discovery categories remain available."
  }, {
    headers: {
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=172800"
    }
  });
}
