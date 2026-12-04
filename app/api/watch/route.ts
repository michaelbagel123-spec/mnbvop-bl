import { NextRequest, NextResponse } from "next/server";
import { getOpenFilm, searchOpenFilms } from "@/lib/archive";
import { CinemetaType, getCinemetaItem, validImdbId } from "@/lib/cinemeta";
import { regionCode, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { findCreativeCommonsFilm } from "@/lib/youtube";
import { findVimeoPublicFilm, getVimeoPublicFilm } from "@/lib/vimeo-ott";
import { createRivuletSession } from "@/lib/rivulet";

export const dynamic = "force-dynamic";

type TmdbContent = {
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  id?: number;
};
type AvailabilityResponse = { results?: Record<string, ProviderRegion> };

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

  if (id.startsWith("vimeo:")) {
    const film = await getVimeoPublicFilm(id.slice("vimeo:".length));
    if (film) return NextResponse.json({ kind: "vimeo", film });
    return NextResponse.json({ kind: "alternative", message: "This title is no longer available from the connected Vimeo OTT catalogue." });
  }

  if (id.startsWith("archive:")) {
    const identifier = id.slice("archive:".length);
    const film = await getOpenFilm(identifier);
    if (film) {
      // Direct byte-range MP4 playback is the reliable default for verified
      // Archive sources. Rivulet HLS remains available as an explicit opt-in.
      if (process.env.ALFAMVIES_USE_RIVULET_HLS === "true") {
        const session = await createRivuletSession(film.videoUrl);
        if (session) {
          return NextResponse.json({
            kind: "hls",
            film,
            session,
            playlistUrl: `/api/rivulet/${session}/master.m3u8?id=${encodeURIComponent(identifier)}`
          }, { headers: { "Cache-Control": "no-store" } });
        }
      }
      return NextResponse.json({ kind: "direct", film }, {
        headers: { "Cache-Control": "no-store" }
      });
    }
    return NextResponse.json({ kind: "alternative", message: "This title is no longer available as a verified open-license video." });
  }

  let title = "";
  let mediaType: "movie" | "tv" = "movie";
  let mediaYear = "";
  let availability: AvailabilityResponse | null = null;

  const tmdbMatch = /^tmdb:(movie|tv):(\d+)$/.exec(id) || /^tmdb:(\d+)$/.exec(id);
  const tmdbType = tmdbMatch ? (tmdbMatch[1] === "tv" ? "tv" : "movie") : null;
  const tmdbId = tmdbMatch ? (tmdbMatch[2] || tmdbMatch[1]) : null;
  const cinemetaMatch = /^cinemeta:(movie|series):(tt\d{5,12})$/.exec(id) || /^cinemeta:(tt\d{5,12})$/.exec(id);
  const cinemetaType: CinemetaType | null = cinemetaMatch
    ? (cinemetaMatch[1] === "series" ? "series" : "movie")
    : null;
  const imdbId = cinemetaMatch ? (cinemetaMatch[2] || cinemetaMatch[1]) : null;

  if (tmdbId && tmdbType) {
    mediaType = tmdbType;
    const endpoint = tmdbType === "tv" ? "/tv/" : "/movie/";
    const [content, providers] = await Promise.all([
      tmdbRequest<TmdbContent>(endpoint + tmdbId, { language: "en-US" }),
      tmdbRequest<AvailabilityResponse>(endpoint + tmdbId + "/watch/providers")
    ]);
    if (!content || !(content.title || content.name)) {
      return NextResponse.json({
        kind: "alternative",
        message: "This title's details could not be loaded from the connected catalogue."
      });
    }
    title = content.title || content.name || "";
    mediaYear = (content.release_date || content.first_air_date || "").slice(0, 4);
    availability = providers;
  } else if (imdbId && cinemetaType && validImdbId(imdbId)) {
    const item = await getCinemetaItem(cinemetaType, imdbId);
    if (!item?.name) {
      return NextResponse.json({
        kind: "alternative",
        message: "This title's metadata is temporarily unavailable. Please try the search again."
      });
    }

    title = item.name;
    mediaType = cinemetaType === "series" ? "tv" : "movie";
    mediaYear = item.year ? String(item.year) : item.released?.slice(0, 4) || "";

    if (item.moviedb_id && process.env.TMDB_READ_ACCESS_TOKEN) {
      const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
      availability = await tmdbRequest<AvailabilityResponse>(
        endpoint + item.moviedb_id + "/watch/providers"
      );
    }
  } else {
    return NextResponse.json({ kind: "alternative", message: "The title identifier is not recognized." }, { status: 400 });
  }

  // Movie cards first attempt an exact rights-checked source match.
  // TV series are never matched to an arbitrary episode or clip by title alone.
  if (mediaType === "movie") {
    const possibleOpenFilms = await searchOpenFilms(title, 12);
    const direct = possibleOpenFilms.find((film) =>
      normalizeTitle(film.title) === normalizeTitle(title) &&
      yearsAreCompatible(mediaYear, film.year)
    );
    if (direct) {
      // Only start the optional HLS transcoder when explicitly requested.
      if (process.env.ALFAMVIES_USE_RIVULET_HLS === "true") {
        const session = await createRivuletSession(direct.videoUrl);
        if (session) {
          return NextResponse.json({
            kind: "hls",
            film: direct,
            session,
            playlistUrl: `/api/rivulet/${session}/master.m3u8?id=${encodeURIComponent(direct.archiveId)}`
          }, { headers: { "Cache-Control": "no-store" } });
        }
      }
      return NextResponse.json({ kind: "direct", film: direct }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    const youtubeFilm = await findCreativeCommonsFilm(title, mediaYear);
    if (youtubeFilm) return NextResponse.json({ kind: "youtube", film: youtubeFilm });

    const vimeoFilm = await findVimeoPublicFilm(title, mediaYear);
    if (vimeoFilm) return NextResponse.json({ kind: "vimeo", film: vimeoFilm });
  }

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
    mediaType,
    region,
    providerPage: regionProviders?.link || null,
    providers,
    message: mediaType === "tv"
      ? "This series is in the catalogue. A licensed season-and-episode playback source is not connected yet."
      : providers.length
        ? "Official viewing options are available for this title in your region."
        : "This title is in the catalogue, but no verified in-player source is connected."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
