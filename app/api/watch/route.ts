import { NextRequest, NextResponse } from "next/server";
import { getOpenFilm, searchOpenFilms } from "@/lib/archive";
import { getCinemetaMovie, validImdbId } from "@/lib/cinemeta";
import { regionCode, tmdbRequest, TmdbMovie, ProviderRegion } from "@/lib/tmdb";
import { findCreativeCommonsFilm } from "@/lib/youtube";
import { findVimeoPublicFilm, getVimeoPublicFilm } from "@/lib/vimeo-ott";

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

type AvailabilityResponse = { results?: Record<string, ProviderRegion> };

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  const region = regionCode();

  if (id.startsWith("vimeo:")) {
    const film = await getVimeoPublicFilm(id.slice("vimeo:".length));
    if (film) return NextResponse.json({ kind: "vimeo", film });
    return NextResponse.json({ kind: "alternative", message: "This title is no longer available from the connected Vimeo OTT catalogue." });
  }

  if (id.startsWith("archive:")) {
    const identifier = id.slice("archive:".length);
    const film = await getOpenFilm(identifier);
    if (film) return NextResponse.json({ kind: "direct", film });
    return NextResponse.json({ kind: "alternative", message: "This title is not currently available from the selected movie file." });
  }

  let title = "";
  let movieYear = "";
  let availability: AvailabilityResponse | null = null;

  const tmdbMatch = /^tmdb:(\d+)$/.exec(id);
  const cinemetaMatch = /^cinemeta:(tt\d{5,12})$/.exec(id);

  if (tmdbMatch) {
    const movieId = tmdbMatch[1];
    const [movie, providerData] = await Promise.all([
      tmdbRequest<TmdbMovie>("/movie/" + movieId, { language: "en-US" }),
      tmdbRequest<AvailabilityResponse>("/movie/" + movieId + "/watch/providers")
    ]);

    if (!movie?.title) {
      return NextResponse.json({
        kind: "alternative",
        message: "Movie details could not be loaded. Configure a TMDB read access token or select the Cinemeta catalogue result."
      });
    }
    title = movie.title;
    movieYear = movie.release_date?.slice(0, 4) || "";
    availability = providerData;
  } else if (cinemetaMatch && validImdbId(cinemetaMatch[1])) {
    const movie = await getCinemetaMovie(cinemetaMatch[1]);
    if (!movie?.name) {
      return NextResponse.json({
        kind: "alternative",
        message: "Movie metadata is temporarily unavailable. Please try the search again."
      });
    }

    title = movie.name;
    movieYear = movie.year ? String(movie.year) : movie.released?.slice(0, 4) || "";

    // Cinemeta supplies movie metadata without a key. When a TMDB token is
    // configured and an external TMDB ID exists, also load provider availability.
    if (movie.moviedb_id && process.env.TMDB_READ_ACCESS_TOKEN) {
      availability = await tmdbRequest<AvailabilityResponse>(
        "/movie/" + movie.moviedb_id + "/watch/providers"
      );
    }
  } else {
    return NextResponse.json({ kind: "alternative", message: "The movie identifier is not recognized." }, { status: 400 });
  }

  // First playable source: a matching Internet Archive file with recognized
  // public-domain or compatible Creative Commons rights metadata.
  const possibleOpenFilms = await searchOpenFilms(title, 12);
  const direct = possibleOpenFilms.find((film) =>
    normalizeTitle(film.title) === normalizeTitle(title) &&
    yearsAreCompatible(movieYear, film.year)
  );
  if (direct) return NextResponse.json({ kind: "direct", film: direct });

  // Second playable source: a long-form video that YouTube currently reports as
  // embeddable and Creative Commons. This uses YouTube's official player.
  const youtubeFilm = await findCreativeCommonsFilm(title, movieYear);
  if (youtubeFilm) return NextResponse.json({ kind: "youtube", film: youtubeFilm });

  const vimeoFilm = await findVimeoPublicFilm(title, movieYear);
  if (vimeoFilm) return NextResponse.json({ kind: "vimeo", film: vimeoFilm });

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
    title,
    region,
    providerPage: regionProviders?.link || null,
    providers,
    message: providers.length
      ? "Official viewing options are available for this title in your region."
      : "This title is in the catalogue, but no direct in-player source or regional provider listing is connected."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
