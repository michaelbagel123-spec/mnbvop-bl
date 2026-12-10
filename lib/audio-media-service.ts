type AudioMediaType = "movie" | "tv";

type AudioMediaServiceResponse = {
  title?: string;
  year?: string;
  overview?: string;
  masterPath?: string;
  audioTracks?: Array<{
    index: number;
    language: string | null;
    label: string;
    default: boolean;
  }>;
};

export type AudioMediaPlayback = {
  playlistUrl: string;
  title: string;
  year: string;
  overview: string;
  audioTracks: NonNullable<AudioMediaServiceResponse["audioTracks"]>;
};

function validBaseUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    const localHttp = parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (parsed.protocol !== "https:" && !localHttp) return null;
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

/**
 * Ask the separately hosted FFmpeg service whether this exact TMDB title or
 * episode has been imported. A miss is deliberately non-fatal: the normal
 * provider resolution path continues unchanged.
 */
export async function resolveAudioMediaPlayback(
  mediaType: AudioMediaType,
  tmdbId: string,
  season = 1,
  episode = 1
): Promise<AudioMediaPlayback | null> {
  if (!/^\d{1,12}$/.test(tmdbId)) return null;

  const serviceUrl = validBaseUrl(process.env.AUDIO_MEDIA_SERVICE_URL);
  const publicUrl = validBaseUrl(process.env.AUDIO_MEDIA_SERVICE_PUBLIC_URL) || serviceUrl;
  const token = process.env.AUDIO_MEDIA_SERVICE_TOKEN;
  if (!serviceUrl || !publicUrl || !token) return null;

  const query = mediaType === "tv"
    ? "?season=" + Math.max(1, Math.trunc(season)) + "&episode=" + Math.max(1, Math.trunc(episode))
    : "";
  const endpoint = serviceUrl + "/v1/titles/" + mediaType + "/" + tmdbId + "/playback" + query;

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.timeout(4500)
    });
    if (response.status === 404) return null;
    if (!response.ok) return null;

    const data = await response.json() as AudioMediaServiceResponse;
    if (typeof data.masterPath !== "string" ||
      !data.masterPath.startsWith("/media/") ||
      data.masterPath.includes("..")) return null;

    const playlist = new URL(data.masterPath, publicUrl);
    if (playlist.origin !== new URL(publicUrl).origin) return null;

    const tracks = Array.isArray(data.audioTracks)
      ? data.audioTracks.filter((track) =>
          Number.isInteger(track.index) &&
          typeof track.label === "string" &&
          (track.language === null || typeof track.language === "string") &&
          typeof track.default === "boolean"
        )
      : [];

    return {
      playlistUrl: playlist.toString(),
      title: typeof data.title === "string" ? data.title : "",
      year: typeof data.year === "string" ? data.year : "",
      overview: typeof data.overview === "string" ? data.overview : "",
      audioTracks: tracks
    };
  } catch {
    // Keep the existing source/provider fallback available if this optional
    // service is offline or has not been configured yet.
    return null;
  }
}
