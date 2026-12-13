import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, searchCinemeta, validImdbId } from "@/lib/cinemeta";
import { buildStreamlyServers } from "@/lib/streamly-servers";
import { getAniListAnime } from "@/lib/anilist";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { searchPlayableCatalogue, resolveProviderPlayback } from "@/lib/streaming/adapters";
import type { PlaybackAudioVariant } from "@/lib/streaming/contracts";
import { resolveAudioMediaPlayback } from "@/lib/audio-media-service";
import { resolveAniFlowPlayback } from "@/lib/aniflow";

export const dynamic = "force-dynamic";

type TmdbContent = {
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  id?: number;
  media_type?: "movie" | "tv" | "person";
};
type AvailabilityResponse = { results?: Record<string, ProviderRegion> };
type TmdbFindResponse = {
  movie_results?: Array<TmdbContent & { id: number }>;
  tv_results?: Array<TmdbContent & { id: number }>;
};

function normalizeTitle(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function justWatchSearchUrl(title: string, region: string): string {
  const country = /^[A-Z]{2}$/.test(region) ? region.toLowerCase() : "it";
  const url = new URL("https://www.justwatch.com/" + country + "/search");
  url.searchParams.set("q", title);
  return url.toString();
}

function publicAudioVariants(variants?: PlaybackAudioVariant[]) {
  return variants?.map((variant) => ({
    language: variant.language,
    label: variant.label,
    delivery: variant.delivery,
    url: variant.url,
    default: variant.default
  }));
}

function readEpisodeNumber(value: string | null): number {
  if (!value || !/^\d{1,4}$/.test(value)) return 1;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 9999 ? parsed : 1;
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  const requestedSeason = readEpisodeNumber(request.nextUrl.searchParams.get("season"));
  const requestedEpisode = readEpisodeNumber(request.nextUrl.searchParams.get("episode"));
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
    return NextResponse.json({ kind: "hls", film, playlistUrl: playback.url, audioVariants: publicAudioVariants(playback.audioVariants) }, {
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (playback?.delivery === "file") {
    return NextResponse.json({
      kind: "direct",
      audioVariants: publicAudioVariants(playback.audioVariants),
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
  let streamlyTmdbId: string | null = tmdbId;
  const cinemetaMatch = /^cinemeta:(movie|series):(tt\d{5,12})$/.exec(id) || /^cinemeta:(tt\d{5,12})$/.exec(id);
  const anilistMatch = /^anilist:(\d+)$/.exec(id);
  let sourceCategory: "movie" | "series" | "anime" = "movie";
  const cinemetaType: CinemetaType | null = cinemetaMatch
    ? (cinemetaMatch[1] === "series" ? "series" : "movie")
    : null;
  const imdbId = cinemetaMatch ? (cinemetaMatch[2] || cinemetaMatch[1]) : null;

  if (tmdbId && tmdbType) {
    mediaType = tmdbType;
    sourceCategory = tmdbType === "tv" ? "series" : "movie";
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
    sourceCategory = cinemetaType === "series" ? "series" : "movie";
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

    // Cinemeta search cards frequently omit moviedb_id even though the IMDb
    // record is valid. Resolve the IMDb ID through TMDB instead of leaving the
    // title visible but without the normal playback-server lookup.
    const rawTmdbId = item.moviedb_id;
    const parsedTmdbId = typeof rawTmdbId === "number" && Number.isInteger(rawTmdbId) && rawTmdbId > 0
      ? String(rawTmdbId)
      : typeof rawTmdbId === "string" && /^[1-9][0-9]{0,11}$/.test(rawTmdbId)
        ? rawTmdbId
        : null;
    if (parsedTmdbId) streamlyTmdbId = parsedTmdbId;

    if (!streamlyTmdbId && tmdbConfigured()) {
      const found = await tmdbRequest<TmdbFindResponse>("/find/" + encodeURIComponent(imdbId), {
        external_source: "imdb_id",
        language: "en-US"
      });
      const match = mediaType === "tv"
        ? found?.tv_results?.[0]
        : found?.movie_results?.[0];
      if (match?.id) streamlyTmdbId = String(match.id);
    }

    if (streamlyTmdbId && tmdbConfigured()) {
      const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
      availability = await tmdbRequest<AvailabilityResponse>(
        endpoint + streamlyTmdbId + "/watch/providers"
      );
    }
  } else if (anilistMatch) {
    sourceCategory = "anime";
    const anime = await getAniListAnime(Number(anilistMatch[1]));
    if (!anime) {
      return NextResponse.json({
        kind: "alternative",
        message: "AniList could not load this anime title. Please try the search again."
      }, { status: 404 });
    }
    title = anime.title;
    mediaType = anime.mediaType;
    mediaYear = anime.year;

    if (tmdbConfigured()) {
      const tmdbSearch = await tmdbRequest<{ results?: TmdbContent[] }>("/search/multi", {
        query: title,
        include_adult: "false",
        language: "en-US",
        page: "1"
      });
      const expectedTitle = normalizeTitle(title);
      const tmdbMatch = (tmdbSearch?.results || []).find((candidate) => {
        if (!candidate.id || candidate.media_type !== mediaType) return false;
        const candidateTitle = normalizeTitle(candidate.title || candidate.name || "");
        if (candidateTitle !== expectedTitle) return false;
        const candidateYear = (candidate.release_date || candidate.first_air_date || "").slice(0, 4);
        if (!mediaYear || !candidateYear) return true;
        return Math.abs(Number(mediaYear) - Number(candidateYear)) <= 1;
      });
      if (tmdbMatch?.id) {
        streamlyTmdbId = String(tmdbMatch.id);
        const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
        availability = await tmdbRequest<AvailabilityResponse>(endpoint + tmdbMatch.id + "/watch/providers");
      }
    }

    // Cinemeta often includes a TMDB cross-reference even when ALFAMVIES has no TMDB API key.
    // Use an exact title/year match only; never pass an AniList ID to a TMDB-based embed URL.
    if (!streamlyTmdbId) {
      const cinemetaTypeForAnime: CinemetaType = mediaType === "tv" ? "series" : "movie";
      const cinemetaCandidates = await searchCinemeta(cinemetaTypeForAnime, title, 24);
      const expectedTitle = normalizeTitle(title);
      const mapped = cinemetaCandidates.find((candidate) => {
        if (!candidate.moviedb_id || !Number.isInteger(candidate.moviedb_id)) return false;
        if (normalizeTitle(candidate.name || "") !== expectedTitle) return false;
        if (!mediaYear || !candidate.year) return true;
        return Math.abs(Number(mediaYear) - Number(candidate.year)) <= 1;
      });
      if (mapped?.moviedb_id) streamlyTmdbId = String(mapped.moviedb_id);
    }
  } else {
    return NextResponse.json({ kind: "alternative", message: "The title identifier is not recognized." }, { status: 400 });
  }

  // Prefer the dedicated multi-audio HLS library when this exact title or
  // episode has been imported into the FFmpeg media service. A miss falls
  // through to the existing provider adapters and external-source handling.
  if (streamlyTmdbId) {
    const audioMedia = await resolveAudioMediaPlayback(
      mediaType,
      streamlyTmdbId,
      requestedSeason,
      requestedEpisode
    );
    if (audioMedia) {
      const resolvedTitle = audioMedia.title || title;
      const resolvedYear = audioMedia.year || mediaYear;
      const resolvedOverview = audioMedia.overview || "";
      return NextResponse.json({
        kind: "hls",
        film: {
          title: resolvedTitle,
          year: resolvedYear,
          overview: resolvedOverview,
          videoUrl: audioMedia.playlistUrl,
          pageUrl: audioMedia.playlistUrl,
          licenseName: "ALFAMVIES Media Library",
          licenseUrl: ""
        },
        playlistUrl: audioMedia.playlistUrl,
        audioMediaService: true,
        mediaType,
        tmdbId: streamlyTmdbId,
        season: mediaType === "tv" ? requestedSeason : undefined,
        episode: mediaType === "tv" ? requestedEpisode : undefined
      }, { headers: { "Cache-Control": "no-store" } });
    }
  }

  // External multi-audio resolver fallback for movies and exact TV episodes.
  // It returns only verified HLS URLs; MANGO reads actual master-manifest tracks
  // or the explicitly labelled per-language HLS variants returned by AniFlow.
  // A failure is non-fatal and leaves the registered ALFAMVIES providers intact.
  if (streamlyTmdbId && (sourceCategory === "movie" || sourceCategory === "series")) {
    const aniFlow = await resolveAniFlowPlayback(
      mediaType,
      streamlyTmdbId,
      requestedSeason,
      requestedEpisode
    );
    if (aniFlow) {
      const resolvedTitle = aniFlow.title || title;
      const resolvedYear = aniFlow.year || mediaYear;
      return NextResponse.json({
        kind: "hls",
        film: {
          title: resolvedTitle,
          year: resolvedYear,
          overview: aniFlow.overview || "",
          videoUrl: aniFlow.playlistUrl,
          pageUrl: "https://github.com/realmichaelstetson/AniFlow-API",
          licenseName: "External stream source — rights not verified by ALFAMVIES",
          licenseUrl: "https://github.com/realmichaelstetson/AniFlow-API"
        },
        playlistUrl: aniFlow.playlistUrl,
        audioVariants: publicAudioVariants(aniFlow.audioVariants),
        mediaType,
        tmdbId: streamlyTmdbId,
        season: mediaType === "tv" ? requestedSeason : undefined,
        episode: mediaType === "tv" ? requestedEpisode : undefined
      }, { headers: { "Cache-Control": "no-store" } });
    }
  }

  // Catalogue metadata and availability are not a video stream. Ask only registered,
  // configured playback adapters for an exact title match; never infer a stream from TMDB.
  const sourceCandidates = await searchPlayableCatalogue(title, sourceCategory, 12);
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
        audioVariants: publicAudioVariants(resolved.audioVariants),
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
      return NextResponse.json({ kind: "hls", film, playlistUrl: resolved.url, audioVariants: publicAudioVariants(resolved.audioVariants) }, {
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

  if (streamlyTmdbId) {
    const servers = buildStreamlyServers(mediaType, streamlyTmdbId, requestedSeason, requestedEpisode);
    if (servers.length) {
      return NextResponse.json({
        kind: "streamly",
        title,
        mediaType,
        region,
        tmdbId: streamlyTmdbId,
        season: mediaType === "tv" ? requestedSeason : undefined,
        episode: mediaType === "tv" ? requestedEpisode : undefined,
        servers,
        providerPage: regionProviders?.link || (title ? justWatchSearchUrl(title, region) : null),
        providers,
        message: "Select a server below. These are third-party embeds; a host response does not guarantee that this title is available or playable."
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }
  }

  return NextResponse.json({
    kind: "providers",
    title,
    mediaType,
    region,
    providerPage: regionProviders?.link || (title ? justWatchSearchUrl(title, region) : null),
    providers,
    message: mediaType === "tv"
      ? "This series is in the catalogue, but no compatible TMDB identifier is available for the external player servers."
      : providers.length
        ? "Official viewing options are available for this title in your region."
        : "This title is in the catalogue, but no compatible external player server is available."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
