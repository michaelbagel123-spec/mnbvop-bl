import { NextRequest, NextResponse } from "next/server";
import { CinemetaType, getCinemetaItem, validImdbId } from "@/lib/cinemeta";
import { regionCode, tmdbConfigured, tmdbRequest, ProviderRegion } from "@/lib/tmdb";
import { findCreativeCommonsFilm } from "@/lib/youtube";
import { findVimeoPublicFilm, getVimeoPublicFilm } from "@/lib/vimeo-ott";
import { getJellyfinEpisodes, getJellyfinItem, jellyfinPlaybackUrl } from "@/lib/jellyfin";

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

  if (id.startsWith("jellyfin:")) {
    const itemId = id.slice("jellyfin:".length);
    const item = await getJellyfinItem(itemId);
    if (!item) {
      return NextResponse.json({
        kind: "alternative",
        message: "ALFAMVIES could not reach this item in the connected Jellyfin library."
      });
    }

    if (item.Type === "Series") {
      const episodes = await getJellyfinEpisodes(item.Id);
      return NextResponse.json({
        kind: "jellyfin-series",
        title: item.Name || "Series",
        episodes: episodes.map((episode) => ({
          id: episode.Id,
          title: episode.Name || "Episode",
          seasonNumber: episode.ParentIndexNumber || 0,
          episodeNumber: episode.IndexNumber || 0,
          overview: episode.Overview || "",
          poster: episode.ImageTags?.Primary
            ? "/api/jellyfin/proxy/Items/" + episode.Id + "/Images/Primary?maxWidth=500"
            : null
        })),
        message: episodes.length
          ? "Choose an episode from your Jellyfin library."
          : "Jellyfin has no playable episodes for this series yet."
      });
    }

    if (item.Type !== "Movie" && item.Type !== "Episode" && item.Type !== "Video") {
      return NextResponse.json({
        kind: "alternative",
        message: "This Jellyfin item is not a playable video."
      });
    }

    const playbackUrl = await jellyfinPlaybackUrl(item.Id);
    if (!playbackUrl) {
      return NextResponse.json({
        kind: "alternative",
        message: "Jellyfin found this title but did not return a playable media source. Check the user's playback permissions and the server's transcoding settings."
      });
    }

    return NextResponse.json({
      kind: "jellyfin",
      title: item.Name || "Jellyfin video",
      playbackUrl,
      captions: (item.MediaSources || []).flatMap((source) =>
        (source.MediaStreams || [])
          .filter((stream) => stream.Type === "Subtitle")
          .map((stream) => ({
            language: stream.Language || "und",
            label: stream.DisplayTitle || stream.Language || "Subtitle",
            index: stream.Index,
            codec: stream.Codec || "unknown",
            external: Boolean(stream.IsExternal)
          }))
      )
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  }

  if (id.startsWith("vimeo:")) {
    const film = await getVimeoPublicFilm(id.slice("vimeo:".length));
    if (film) return NextResponse.json({ kind: "vimeo", film });
    return NextResponse.json({ kind: "alternative", message: "This title is no longer available from the connected Vimeo OTT catalogue." });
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

  // Metadata-provider availability is not a video stream. Until a licensed
  // content supplier is connected, only explicitly configured in-player
  // sources may be returned as playable.
  if (mediaType === "movie") {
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
