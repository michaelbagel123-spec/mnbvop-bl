import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, searchCinemeta, validImdbId } from "@/lib/cinemeta";
import { buildStreamlyServers } from "@/lib/streamly-servers";

import { getAniListAnime } from "@/lib/anilist";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { searchPlayableCatalogue, resolveProviderPlayback } from "@/lib/streaming/adapters";
import { searchStremioAddonsByExternalIds, stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";
import { getJustWatchOffers } from "@/lib/justwatch-offers";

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
type AuthorizedSourceOption = {
  id: string;
  providerId: string;
  name: string;
  delivery: "file" | "hls" | "dash" | "embed";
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

function episodeNumber(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 9999 ? parsed : 1;
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  const region = regionCode();
  const preferredAudioLanguage = (request.nextUrl.searchParams.get("audioLanguage") || "it").trim().slice(0, 40);
  const playbackContext = {
    season: episodeNumber(request.nextUrl.searchParams.get("season")),
    episode: episodeNumber(request.nextUrl.searchParams.get("episode")),
    preferredAudioLanguage: preferredAudioLanguage || "it",
    requirePreferredAudioLanguage: request.nextUrl.searchParams.get("requireAudioLanguage") === "1"
  };

  const playback = await resolveProviderPlayback(id, playbackContext);
  if (playback?.delivery === "dash") {
    const film = {
      title: playback.title,
      year: playback.year,
      overview: playback.overview,
      videoUrl: playback.url,
      pageUrl: playback.referenceUrl || playback.url,
      licenseName: playback.licenseName || "Partner entitlement",
      licenseUrl: playback.licenseUrl || "",
      attribution: playback.attribution,
      captions: playback.captions || [],
      humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
    };
    return NextResponse.json({
      kind: "dash",
      film,
      manifestUrl: playback.url,
      drm: playback.drm || null,
      mediaType: playback.mediaType === "tv" ? "tv" : "movie",
      sourceId: id
    }, { headers: { "Cache-Control": "no-store" } });
  }
  if (playback?.delivery === "hls") {
    const film = {
      title: playback.title,
      year: playback.year,
      overview: playback.overview,
      videoUrl: playback.url,
      pageUrl: playback.referenceUrl || playback.url,
      licenseName: playback.licenseName || "Partner entitlement",
      licenseUrl: playback.licenseUrl || "",
      attribution: playback.attribution,
      captions: playback.captions || [],
      humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
    };
    return NextResponse.json({
      kind: "hls",
      film,
      playlistUrl: playback.url,
      mediaType: playback.mediaType === "tv" ? "tv" : "movie",
      sourceId: id
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (playback?.delivery === "file") {
    return NextResponse.json({
      kind: "direct",
      mediaType: playback.mediaType === "tv" ? "tv" : "movie",
      sourceId: id,
      film: {
        title: playback.title,
        year: playback.year,
        overview: playback.overview,
        videoUrl: playback.url,
        pageUrl: playback.referenceUrl || playback.url,
        licenseName: playback.licenseName || "Declared open licence",
        licenseUrl: playback.licenseUrl || "",
        attribution: playback.attribution,
        captions: playback.captions || [],
      humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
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
  const stremioExternalIds = new Set<string>();
  if (imdbId) stremioExternalIds.add(imdbId);
  if (tmdbId) stremioExternalIds.add("tmdb:" + tmdbId);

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
    if (item.moviedb_id && Number.isInteger(item.moviedb_id)) streamlyTmdbId = String(item.moviedb_id);

    if (item.moviedb_id && tmdbConfigured()) {
      const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
      availability = await tmdbRequest<AvailabilityResponse>(
        endpoint + item.moviedb_id + "/watch/providers"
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

  // Catalogue metadata and availability are not a video stream. Ask only registered,
  // authorised playback adapters for an exact title match; never infer a stream from TMDB.
  if (streamlyTmdbId) stremioExternalIds.add("tmdb:" + streamlyTmdbId);
  if (tmdbId && tmdbType && stremioAddonConfigured()) {
    const externalIdsPath = (tmdbType === "tv" ? "/tv/" : "/movie/") + tmdbId + "/external_ids";
    const externalIds = await tmdbRequest<{ imdb_id?: string }>(externalIdsPath);
    if (externalIds?.imdb_id && validImdbId(externalIds.imdb_id)) {
      stremioExternalIds.add(externalIds.imdb_id);
    }
  }

  const [catalogueCandidates, directIdCandidates] = await Promise.all([
    searchPlayableCatalogue(title, sourceCategory, 12),
    sourceCategory === "movie" || sourceCategory === "series"
      ? searchStremioAddonsByExternalIds(
          Array.from(stremioExternalIds),
          sourceCategory,
          { title, year: mediaYear },
          playbackContext
        )
      : Promise.resolve([])
  ]);
  const candidateIds = new Set<string>();
  const sourceCandidates = [...catalogueCandidates, ...directIdCandidates].filter((candidate) => {
    if (candidateIds.has(candidate.id)) return false;
    candidateIds.add(candidate.id);
    return true;
  });
  const expectedTitle = normalizeTitle(title);
  const matchingSources = sourceCandidates.filter((candidate) => {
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

  const resolvedSources = (await Promise.all(matchingSources.map(async (candidate) => ({
    candidate,
    playback: await resolveProviderPlayback(candidate.id, playbackContext)
  })))).filter((entry): entry is typeof entry & { playback: NonNullable<typeof entry.playback> } =>
    Boolean(entry.playback)
  );

  const sourceNames: Record<string, string> = {
    "wikimedia-commons": "Wikimedia Commons",
    "vimeo-ott": "Vimeo OTT",
    "partner-feed": "Authorised content partner",
    "stremio-addons": "Configured Stremio add-on"
  };
  const sourceOptions: AuthorizedSourceOption[] = resolvedSources.flatMap(({ candidate, playback }) =>
    playback.delivery === "file" || playback.delivery === "hls" || playback.delivery === "dash" || playback.delivery === "embed"
      ? [{
          id: candidate.id,
          providerId: candidate.providerId,
          name: sourceNames[candidate.providerId] || "Authorised provider",
          delivery: playback.delivery
        }]
      : []
  );

  if (sourceOptions.length > 1) {
    return NextResponse.json({
      kind: "source-options",
      title,
      mediaType,
      sources: sourceOptions,
      message: "More than one configured and rights-reviewed ALFAMVIES source matched this title. Choose the source you want to play."
    }, { headers: { "Cache-Control": "no-store" } });
  }

  if (resolvedSources.length === 1) {
    const resolved = resolvedSources[0].playback;
    if (resolved.delivery === "file") {
      return NextResponse.json({
        kind: "direct",
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: resolvedSources[0].candidate.id,
        film: {
          title: resolved.title,
          year: resolved.year,
          overview: resolved.overview,
          videoUrl: resolved.url,
          pageUrl: resolved.referenceUrl || resolved.url,
          licenseName: resolved.licenseName || "Declared open licence",
          licenseUrl: resolved.licenseUrl || "",
          attribution: resolved.attribution,
          captions: resolved.captions || [],
          humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
        }
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved.delivery === "hls") {
      const film = {
        title: resolved.title,
        year: resolved.year,
        overview: resolved.overview,
        videoUrl: resolved.url,
        pageUrl: resolved.referenceUrl || resolved.url,
        licenseName: resolved.licenseName || "Partner entitlement",
        licenseUrl: resolved.licenseUrl || "",
        attribution: resolved.attribution,
        captions: resolved.captions || [],
          humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
      };
      return NextResponse.json({
        kind: "hls",
        film,
        playlistUrl: resolved.url,
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: resolvedSources[0].candidate.id
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }
    if (resolved.delivery === "dash") {
      const film = {
        title: resolved.title,
        year: resolved.year,
        overview: resolved.overview,
        videoUrl: resolved.url,
        pageUrl: resolved.referenceUrl || resolved.url,
        licenseName: resolved.licenseName || "Partner entitlement",
        licenseUrl: resolved.licenseUrl || "",
        attribution: resolved.attribution,
        captions: resolved.captions || [],
        humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
      };
      return NextResponse.json({
        kind: "dash",
        film,
        manifestUrl: resolved.url,
        drm: resolved.drm || null,
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: resolvedSources[0].candidate.id
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved.delivery === "embed" && resolved.providerId === "vimeo-ott") {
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

  const justWatchOffers = await getJustWatchOffers(title, mediaYear, mediaType);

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

  // Keep the existing Streamly-compatible server list available to the player.
  // JustWatch remains attached as an external-provider fallback in the result.
  if (streamlyTmdbId) {
    const servers = buildStreamlyServers(mediaType, streamlyTmdbId);
    if (servers.length) {
      return NextResponse.json({
        kind: "streamly",
        title,
        mediaType,
        region,
        tmdbId: streamlyTmdbId,
        servers,
        providerPage: regionProviders?.link || (title ? justWatchSearchUrl(title, region) : null),
        providers,
        justWatchOffers,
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
    justWatchOffers,
    message: (providers.length > 0 || justWatchOffers.length > 0)
      ? "No verified in-player stream is connected for this title. Choose an official Italian streaming service below to open its own player."
      : "This title is in the catalogue, but no compatible, verified playback source is currently connected."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
