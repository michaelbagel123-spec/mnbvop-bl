import { NextResponse } from "next/server";
import { tmdbConfigured, tmdbRequest } from "@/lib/tmdb";

export const revalidate = 86400;

type TmdbGenre = { id: number; name: string };

export async function GET() {
  const data = await tmdbRequest<{ genres?: TmdbGenre[] }>("/genre/movie/list", {
    language: "it-IT"
  });

  return NextResponse.json({
    genres: Array.isArray(data?.genres) ? data.genres : [],
    configured: tmdbConfigured(),
    message: tmdbConfigured()
      ? data ? "" : "TMDB è configurato, ma l’elenco dei generi non è temporaneamente disponibile."
      : "Collega il token server o la chiave API TMDB per attivare la ricerca dei generi. Le altre categorie di ALFAMVIES restano disponibili."
  }, {
    headers: {
      "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=172800"
    }
  });
}
