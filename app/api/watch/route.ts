import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, searchCinemeta, validImdbId } from "@/lib/cinemeta";

import { getAniListAnime } from "@/lib/anilist";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { searchPlayableCatalogue, resolveProviderPlayback } from "@/lib/streaming/adapters";
import { searchStremioAddonsByExternalIds, stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";
import { getJustWatchOffers } from "@/lib/justwatch-offers";
import { buildStreamlyServers } from "@/lib/streamly-servers";
import type { ResolvedPlayback } from "@/lib/streaming/contracts";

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
  delivery: "file" | "hls" | "dash";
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

function isSupportedTitleId(value: string): boolean {
  if (!value || value.length > 4700 || /[\u0000-\u001f]/.test(value)) return false;
  return /^(?:tmdb:(?:(?:movie|tv):)?\d{1,12}|cinemeta:(?:(?:movie|series):)?tt\d{5,12}|anilist:\d{1,10})$/.test(value) ||
    /^partner:(?:sofast|fast-channels-tv|vubiquity|pluto-tv):[A-Za-z0-9._:-]{1,128}$/.test(value) ||
    /^stremio:[A-Za-z0-9._-]{1,48}:(?:movie|series) :.{1,4608}$/.test(value);
}

function episodeNumber(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 9999 ? parsed : 1;
}

function hasItalianAudioDeclaration(playback: ResolvedPlayback): boolean {
  const languages = [
    ...(playback.audioLanguages || []),
    ...(playback.humanDubs || []).map((dub) => dub.language)
  ].map((value) => value.trim().toLowerCase().split(/[-_]/)[0]);
  return languages.some((language) => ["it", "ita", "italian", "italiano"].includes(language));
}

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") || "";
  if (!isSupportedTitleId(id)) {
    return NextResponse.json(
      { kind: "alternative", message: "The title identifier is invalid or too long." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const region = regionCode();
  const preferredAudioLanguage = "it";
  const playbackContext = {
    season: episodeNumber(request.nextUrl.searchParams.get("season")),
    episode: episodeNumber(request.nextUrl.searchParams.get("episode")),
    preferredAudioLanguage
  };

  const playback = await resolveProviderPlayback(id, playbackContext);
  if (playback && (playback.delivery === "embed" || !hasItalianAudioDeclaration(playback))) {
    return NextResponse.json({
      kind: "alternative",
      message: "This source does not declare an Italian audio track for this title. ALFAMVIES will not play it in another language."
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  }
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
      audioLanguages: playback.audioLanguages || (playback.humanDubs || []).map((dub) => dub.language),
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
      audioLanguages: playback.audioLanguages || (playback.humanDubs || []).map((dub) => dub.language),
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
        audioLanguages: playback.audioLanguages || (playback.humanDubs || []).map((dub) => dub.language),
        humanDubs: (playback.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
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
  let tmdbMediaId: string | null = tmdbId;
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
        message: "The title details could not be loaded from the connected catalogue."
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
        message: "Metadata for this title is temporarily unavailable. Please try your search again."
      });
    }

    title = item.name;
    mediaType = cinemetaType === "series" ? "tv" : "movie";
    mediaYear = item.year ? String(item.year) : item.released?.slice(0, 4) || "";
    if (item.moviedb_id && Number.isInteger(item.moviedb_id)) tmdbMediaId = String(item.moviedb_id);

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
        message: "AniList could not load this anime title. Please try your search again."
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
        tmdbMediaId = String(tmdbMatch.id);
        const endpoint = mediaType === "tv" ? "/tv/" : "/movie/";
        availability = await tmdbRequest<AvailabilityResponse>(endpoint + tmdbMatch.id + "/watch/providers");
      }
    }

    // Cinemeta often includes a TMDB cross-reference even when ALFAMVIES has no TMDB API key.
    // Use an exact title/year match only; never pass an AniList ID as a TMDB media ID.
    if (!tmdbMediaId) {
      const cinemetaTypeForAnime: CinemetaType = mediaType === "tv" ? "series" : "movie";
      const cinemetaCandidates = await searchCinemeta(cinemetaTypeForAnime, title, 24);
      const expectedTitle = normalizeTitle(title);
      const mapped = cinemetaCandidates.find((candidate) => {
        if (!candidate.moviedb_id || !Number.isInteger(candidate.moviedb_id)) return false;
        if (normalizeTitle(candidate.name || "") !== expectedTitle) return false;
        if (!mediaYear || !candidate.year) return true;
        return Math.abs(Number(mediaYear) - Number(candidate.year)) <= 1;
      });
      if (mapped?.moviedb_id) tmdbMediaId = String(mapped.moviedb_id);
    }
  } else {
    return NextResponse.json({ kind: "alternative", message: "The title identifier is not recognised." }, { status: 400 });
  }

  // Catalogue metadata and availability are not a video stream. Ask only registered,
  // authorised playback adapters for an exact title match; never infer a stream from TMDB.
  if (tmdbMediaId) stremioExternalIds.add("tmdb:" + tmdbMediaId);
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
  })))).filter((entry): entry is typeof entry & { playback: ResolvedPlayback } =>
    Boolean(entry.playback && entry.playback.delivery !== "embed" && hasItalianAudioDeclaration(entry.playback))
  );

  const sourceNames: Record<string, string> = {
    "partner-feed": "Authorised partner",
    "stremio-addons": "Configured Stremio add-on"
  };
  const sourceOptions: AuthorizedSourceOption[] = resolvedSources.flatMap(({ candidate, playback }) =>
    playback.delivery === "file" || playback.delivery === "hls" || playback.delivery === "dash"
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
      message: "Multiple ALFAMVIES sources passed the configured rights and Italian-audio checks. The player will try the first source and automatically switch if playback fails."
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
          audioLanguages: resolved.audioLanguages || ["it"],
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
        audioLanguages: resolved.audioLanguages || ["it"],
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
        audioLanguages: resolved.audioLanguages || ["it"],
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

  // Preserve the historical server selector as a fallback after configured,
  // Italian-audio-qualified playback sources have been checked above.
  // External iframe players cannot expose audio tracks to ALFAMVIES, so the UI
  // labels them as unverified and asks viewers to check the spoken language.
  if (tmdbMediaId && buildStreamlyServers(mediaType, tmdbMediaId).length > 0) {
    return NextResponse.json({
      kind: "streamly",
      title,
      mediaType,
      region,
      tmdbId: tmdbMediaId,
      providerPage: regionProviders?.link || (title ? justWatchSearchUrl(title, region) : null),
      providers,
      justWatchOffers,
      message: "Choose an external playback server. ALFAMVIES cannot verify its audio tracks or distribution rights; check that the host provides spoken Italian audio."
    }, { headers: { "Cache-Control": "no-store" } });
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
      ? "No compatible source declaring Italian audio is connected for this title. Official service links open outside ALFAMVIES; check the audio language on that service."
      : "This title is in the catalogue, but ALFAMVIES could not verify an Italian-audio source. It will not be played in another language."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
