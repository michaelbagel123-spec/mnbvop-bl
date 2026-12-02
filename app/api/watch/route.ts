import { NextRequest, NextResponse } from "next/server";
import { getOpenFilm, searchOpenFilms } from "@/lib/archive";
import { regionCode, tmdbRequest, TmdbMovie, ProviderRegion } from "@/lib/tmdb";
import { findCreativeCommonsFilm } from "@/lib/youtube";
import { jellyfinItemId } from "@/lib/jellyfin";

export const dynamic = "force-dynamic";

function normalizeTitle(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function yearsAreCompatible(movieYear: string, archiveYear?: string): boolean {
  if (!archiveYear || !movieYear) return true;
  const a = Number(movieYear);
  const b = Number(archiveYear);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1;
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  const region = regionCode();

  if (id.startsWith("jellyfin:")) {
    const itemId = jellyfinItemId(id.slice("jellyfin:".length));
    if (!itemId) return NextResponse.json({ kind: "alternative" }, { status: 400 });
    return NextResponse.json({
      kind: "jellyfin",
      film: {
        streamUrl: "/api/jellyfin/stream/" + itemId,
        title: "Your media library"
      }
    });
  }

  if (id.startsWith("archive:")) {
    const identifier = id.slice("archive:".length);
    const film = await getOpenFilm(identifier);
    if (film) return NextResponse.json({ kind: "direct", film });
    return NextResponse.json({ kind: "alternative", message: "This title is not currently verified for direct playback." });
  }

  const match = /^tmdb:(\d+)$/.exec(id);
  if (!match) return NextResponse.json({ kind: "alternative" }, { status: 400 });

  const movieId = match[1];
  const [movie, availability] = await Promise.all([
    tmdbRequest<TmdbMovie>("/movie/" + movieId, { language: "en-US" }),
    tmdbRequest<{ results?: Record<string, ProviderRegion> }>("/movie/" + movieId + "/watch/providers")
  ]);

  if (!movie?.title) {
    return NextResponse.json({ kind: "alternative", message: "Viewing options could not be checked right now." });
  }

  // Only serve an Internet Archive file after confirming both the rights metadata
  // and a close title/year match. Similar-looking titles are never auto-played.
  const possibleOpenFilms = await searchOpenFilms(movie.title, 12);
  const movieYear = movie.release_date?.slice(0, 4) || "";
  const direct = possibleOpenFilms.find((film) =>
    normalizeTitle(film.title) === normalizeTitle(movie.title) &&
    yearsAreCompatible(movieYear, film.year)
  );

  if (direct) return NextResponse.json({ kind: "direct", film: direct });

  // Second direct-play path: an embeddable, long-form video that YouTube
  // currently reports as Creative Commons licensed.
  const youtubeFilm = await findCreativeCommonsFilm(movie.title, movieYear);
  if (youtubeFilm) return NextResponse.json({ kind: "youtube", film: youtubeFilm });

  const regionProviders = availability?.results?.[region];
  const groups = [
    { label: "Free", items: regionProviders?.free || [] },
    { label: "With ads", items: regionProviders?.ads || [] },
    { label: "Subscription", items: regionProviders?.flatrate || [] },
    { label: "Rent", items: regionProviders?.rent || [] },
    { label: "Buy", items: regionProviders?.buy || [] }
  ];
  const providers = groups.flatMap((group) => group.items.map((provider) => ({
    id: provider.provider_id,
    name: provider.provider_name,
    logo: provider.logo_path ? "https://image.tmdb.org/t/p/w92" + provider.logo_path : null,
    type: group.label
  })));

  return NextResponse.json({
    kind: "providers",
    title: movie.title,
    region,
    providerPage: regionProviders?.link || null,
    providers,
    message: providers.length
      ? "Choose a provider to continue. Provider playback takes place on its official service."
      : "No verified provider listing is available for this title in your region right now."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
