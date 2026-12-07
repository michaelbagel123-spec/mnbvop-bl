import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, validImdbId } from "@/lib/cinemeta";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { searchPlayableCatalogue, resolveProviderPlayback } from "@/lib/streaming/adapters";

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

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  const region = regionCode();

  const playback = await resolveProviderPlayback(id);
  if (playback?.delivery === "hls") {
    const film = {
      title: playback.title,
      year: playback.year,
      overview: playback.overview,
      videoUrl: playback.url,
      pageUrl: playback.referenceUrl || playback.url,
      licenseName: playback.licenseName || "Partner entitlement",
      licenseUrl: playback.licenseUrl || "",
      attribution: playback.attribution
    };
    return NextResponse.json({ kind: "hls", film, playlistUrl: playback.url }, {
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (playback?.delivery === "file") {
    return NextResponse.json({
      kind: "direct",
      film: {
        title: playback.title,
        year: playback.year,
        overview: playback.overview,
        videoUrl: playback.url,
        pageUrl: playback.referenceUrl || playback.url,
        licenseName: playback.licenseName || "Declared open licence",
        licenseUrl: playback.licenseUrl || "",
        attribution: playback.attribution
      }
    }, { headers: { "Cache-Control": "no-store" } });
  }
  if (playback?.delivery === "embed" && playback.providerId === "vimeo-ott") {
    return NextResponse.json({
      kind: "vimeo",
      film: {
        id: playback.itemId,
        title: playback.title,
        year: playback.year,
        overview: playback.overview,
        poster: playback.poster,
        embedUrl: playback.url,
        source: "vimeo"
      }
    }, { headers: { "Cache-Control": "no-store" } });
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

    if (item.moviedb_id && tmdbConfigured()) {
      const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
      availability = await tmdbRequest<AvailabilityResponse>(
        endpoint + item.moviedb_id + "/watch/providers"
      );
    }
  } else {
    return NextResponse.json({ kind: "alternative", message: "The title identifier is not recognized." }, { status: 400 });
  }

  // Catalogue metadata and availability are not a video stream. Ask only registered,
  // authorised playback adapters for an exact title match; never infer a stream from TMDB.
  const sourceCategory = mediaType === "tv" ? "series" : "movie";
  const sourceCandidates = await searchPlayableCatalogue(title, sourceCategory, 12);
  const normalizeTitle = (value: string) => value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const expectedTitle = normalizeTitle(title);
  const matchingSource = sourceCandidates.find((candidate) => {
    const candidateTitle = normalizeTitle(candidate.title);
    const titleMatch = candidateTitle === expectedTitle ||
      candidateTitle.startsWith(expectedTitle + " ") ||
      candidateTitle.endsWith(" " + expectedTitle);
    if (!titleMatch) return false;
    if (!mediaYear || !candidate.year) return true;
    const a = Number(mediaYear);
    const b = Number(candidate.year);
    return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1;
  });
  if (matchingSource) {
    const resolved = await resolveProviderPlayback(matchingSource.id);
    if (resolved?.delivery === "file") {
      return NextResponse.json({
        kind: "direct",
        film: {
          title: resolved.title,
          year: resolved.year,
          overview: resolved.overview,
          videoUrl: resolved.url,
          pageUrl: resolved.referenceUrl || resolved.url,
          licenseName: resolved.licenseName || "Declared open licence",
          licenseUrl: resolved.licenseUrl || "",
          attribution: resolved.attribution
        }
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved?.delivery === "hls") {
      const film = {
        title: resolved.title,
        year: resolved.year,
        overview: resolved.overview,
        videoUrl: resolved.url,
        pageUrl: resolved.referenceUrl || resolved.url,
        licenseName: resolved.licenseName || "Partner entitlement",
        licenseUrl: resolved.licenseUrl || "",
        attribution: resolved.attribution
      };
      return NextResponse.json({ kind: "hls", film, playlistUrl: resolved.url }, {
        headers: { "Cache-Control": "no-store" }
      });
    }
    if (resolved?.delivery === "embed" && resolved.providerId === "vimeo-ott") {
      return NextResponse.json({
        kind: "vimeo",
        film: {
          id: resolved.itemId,
          title: resolved.title,
          year: resolved.year,
          overview: resolved.overview,
          poster: resolved.poster,
          embedUrl: resolved.url,
          source: "vimeo"
        }
      }, { headers: { "Cache-Control": "no-store" } });
    }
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
