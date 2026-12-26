import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, searchCinemeta, validImdbId } from "@/lib/cinemeta";
import { getAniListAnime } from "@/lib/anilist";
import { regionCode, tmdbConfigured, tmdbRequest } from "@/lib/tmdb";
import { searchPlayableCatalogue, resolveProviderPlayback } from "@/lib/streaming/adapters";
import { partnerFeedConfigured } from "@/lib/streaming/adapters/partner-feed";
import { searchStremioAddonsByExternalIds, stremioAddonConfigured } from "@/lib/streaming/adapters/stremio-addon";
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
    /^stremio:[A-Za-z0-9._-]{1,48}:(?:movie|series):.{1,4608}$/.test(value);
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

  // A provider embed (or a file with no Italian-audio declaration) is not
  // a verified direct stream. Ignore that candidate and continue through the
  // normal catalogue and external-player fallback flow instead of returning
  // early and preventing the configured fallback players from being reached.
  let title = "";
  let mediaType: "movie" | "tv" = "movie";
  let mediaYear = "";

  const tmdbMatch = /^tmdb:(movie|tv):(\d+)$/.exec(id) || /^tmdb:(\d+)$/.exec(id);
  const tmdbType = tmdbMatch ? (tmdbMatch[1] === "tv" ? "tv" : "movie") : null;
  const tmdbId = tmdbMatch ? (tmdbMatch[2] || tmdbMatch[1]) : null;
  let tmdbMediaId: string | null = tmdbId;
  const cinemetaMatch = /^cinemeta:(movie|series):(tt\d{5,12})$/.exec(id) || /^cinemeta:(tt\d{5,12})$/.exec(id);
  const anilistMatch = /^anilist:(\d+)$/.exec(id);

  // Catalogue cards already carry the TMDB ID and display title. When there
  // is no configured authorised source adapter, launch the existing player
  // immediately instead of waiting on metadata and availability APIs.
  if (tmdbMatch && !partnerFeedConfigured() && !stremioAddonConfigured()) {
    const fallbackTitle = (request.nextUrl.searchParams.get("title") || "").trim().slice(0, 100);
    if (fallbackTitle) {
      const fallbackMediaType: "movie" | "tv" = tmdbMatch[1] === "tv" ? "tv" : "movie";
      const fallbackTmdbId = tmdbMatch[2] || tmdbMatch[1];
      return NextResponse.json({
        kind: "streamly",
        title: fallbackTitle,
        mediaType: fallbackMediaType,
        region,
        tmdbId: fallbackTmdbId,
        providerPage: justWatchSearchUrl(fallbackTitle, region),
        providers: [],
        justWatchOffers: [],
        message: "Opening the available player. Official service availability is available separately."
      }, {
        headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" }
      });
    }
  }
  const initialPlayback = await resolveProviderPlayback(id, playbackContext);
  const playback = initialPlayback &&
    initialPlayback.delivery !== "embed" &&
    hasItalianAudioDeclaration(initialPlayback)
    ? initialPlayback
    : null;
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
    const content = await tmdbRequest<TmdbContent>(endpoint + tmdbId, { language: "en-US" });
    if (!content || !(content.title || content.name)) {
      return NextResponse.json({
        kind: "alternative",
        message: "The title details could not be loaded from the connected catalogue."
      });
    }
    title = content.title || content.name || "";
    mediaYear = (content.release_date || content.first_air_date || "").slice(0, 4);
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

  // Keep the click-to-player path bounded. Independent providers can be slow
  // or offline; do not make the viewer wait for every catalogue to time out.
  const sourceLookup = Promise.all([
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
  const [catalogueCandidates, directIdCandidates] = await Promise.race([
    sourceLookup,
    new Promise<[Awaited<ReturnType<typeof searchPlayableCatalogue>>, Awaited<ReturnType<typeof searchStremioAddonsByExternalIds>>]>(
      (resolve) => setTimeout(() => resolve([[], []]), 2200)
    )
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


  // Resolve providers concurrently and use the first source that actually
  // returns a playable file/HLS/DASH rendition with Italian audio metadata.
  // The browser receives the resolved URL directly; it does not resolve it a
  // second time. Other matching IDs remain available for failover.
  const firstPlayableSource = await Promise.race([
    Promise.any(matchingSources.map(async (candidate) => {
      const playback = await resolveProviderPlayback(candidate.id, playbackContext);
      if (!playback || playback.delivery === "embed" || !hasItalianAudioDeclaration(playback)) {
        throw new Error("Candidate is not a verified playable stream.");
      }
      return { candidate, playback };
    })).catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200))
  ]);

  if (firstPlayableSource) {
    const { candidate, playback: resolved } = firstPlayableSource;
    const fallbackSourceIds = matchingSources
      .filter((other) => other.id !== candidate.id)
      .map((other) => other.id);
    const film = {
      title: resolved.title,
      year: resolved.year,
      overview: resolved.overview,
      videoUrl: resolved.url,
      pageUrl: resolved.referenceUrl || resolved.url,
      licenseName: resolved.licenseName || (resolved.delivery === "file" ? "Declared open licence" : "Partner entitlement"),
      licenseUrl: resolved.licenseUrl || "",
      attribution: resolved.attribution,
      captions: resolved.captions || [],
      audioLanguages: resolved.audioLanguages || (resolved.humanDubs || []).map((dub) => dub.language),
      humanDubs: (resolved.humanDubs || []).map(({ language, label, renditionName }) => ({ language, label, renditionName }))
    };

    if (resolved.delivery === "file") {
      return NextResponse.json({
        kind: "direct", mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: candidate.id, fallbackSourceIds, film
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved.delivery === "hls") {
      return NextResponse.json({
        kind: "hls", film, playlistUrl: resolved.url,
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: candidate.id, fallbackSourceIds
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (resolved.delivery === "dash") {
      return NextResponse.json({
        kind: "dash", film, manifestUrl: resolved.url, drm: resolved.drm || null,
        mediaType: resolved.mediaType === "tv" ? "tv" : mediaType,
        sourceId: candidate.id, fallbackSourceIds
      }, { headers: { "Cache-Control": "no-store" } });
    }
  }

  const providers: Array<{ id: number; name: string; logo: string | null; type: string }> = [];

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
      providerPage: title ? justWatchSearchUrl(title, region) : null,
      providers,
      justWatchOffers: [],
      message: "Choose an external playback server. ALFAMVIES cannot verify its audio tracks or distribution rights; check that the host provides spoken Italian audio."
    }, { headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({
    kind: "providers",
    title,
    mediaType,
    region,
    providerPage: title ? justWatchSearchUrl(title, region) : null,
    providers,
    justWatchOffers: [],
    message: "No compatible source declaring Italian audio is connected for this title. Official service links open outside ALFAMVIES; check the audio language on that service."
  }, {
    headers: { "Cache-Control": "no-store" }
  });
}
