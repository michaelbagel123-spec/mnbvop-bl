type YouTubeSearchItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelId?: string;
    channelTitle?: string;
  };
};

type YouTubeVideoItem = {
  id?: string;
  status?: {
    embeddable?: boolean;
    license?: string;
  };
  contentDetails?: {
    duration?: string;
  };
};

export type YouTubeFilmStream = {
  videoId: string;
  videoTitle: string;
  channelTitle: string;
  watchUrl: string;
  embedUrl: string;
  license: "Creative Commons";
};

function normalize(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function durationSeconds(value: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
}

function titleMatches(movieTitle: string, candidateTitle: string): boolean {
  const expected = normalize(movieTitle);
  const candidate = normalize(candidateTitle);
  if (!expected || !candidate) return false;
  return candidate === expected ||
    candidate.startsWith(expected + " ") ||
    candidate.includes(" " + expected + " ");
}

export async function findCreativeCommonsFilm(
  title: string,
  year?: string
): Promise<YouTubeFilmStream | null> {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey || !title.trim()) return null;

  const region = (process.env.STREAMING_REGION || "IT").trim().toUpperCase();
  const search = new URL("https://www.googleapis.com/youtube/v3/search");
  const searchParams: Record<string, string> = {
    key: apiKey,
    part: "snippet",
    type: "video",
    q: [title, year, "full movie"].filter(Boolean).join(" "),
    videoLicense: "creativeCommon",
    videoEmbeddable: "true",
    videoSyndicated: "true",
    videoDuration: "long",
    maxResults: "10",
    regionCode: /^[A-Z]{2}$/.test(region) ? region : "IT",
    relevanceLanguage: "en"
  };
  Object.entries(searchParams).forEach(([key, value]) => search.searchParams.set(key, value));

  try {
    const searchResponse = await fetch(search, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!searchResponse.ok) return null;
    const searchData = await searchResponse.json() as { items?: YouTubeSearchItem[] };

    const trustedChannels = (process.env.YOUTUBE_TRUSTED_CHANNEL_IDS || "")
      .split(",").map((value) => value.trim()).filter(Boolean);

    const candidates = (searchData.items || []).filter((item) => {
      const candidateTitle = item.snippet?.title || "";
      const channelTitle = item.snippet?.channelTitle || "";
      const excluded = /\b(trailer|teaser|review|reaction|recap|explained|clip|scene|soundtrack|behind the scenes|fan made)\b/i;
      return Boolean(item.id?.videoId) &&
        titleMatches(title, candidateTitle) &&
        (!trustedChannels.length || trustedChannels.includes(item.snippet?.channelId || "")) &&
        !excluded.test(candidateTitle) &&
        !excluded.test(channelTitle);
    });

    if (candidates.length === 0) return null;

    // Re-check the actual video resource. The search filter is not treated as proof
    // that the selected result is still embeddable or still marked Creative Commons.
    const ids = candidates.map((item) => item.id!.videoId!).join(",");
    const detailsUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
    detailsUrl.searchParams.set("key", apiKey);
    detailsUrl.searchParams.set("part", "status,contentDetails");
    detailsUrl.searchParams.set("id", ids);

    const detailsResponse = await fetch(detailsUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });
    if (!detailsResponse.ok) return null;
    const details = await detailsResponse.json() as { items?: YouTubeVideoItem[] };
    const byId = new Map((details.items || []).map((item) => [item.id, item]));

    for (const candidate of candidates) {
      const videoId = candidate.id?.videoId;
      if (!videoId) continue;

      const video = byId.get(videoId);
      if (
        video?.status?.embeddable !== true ||
        video.status.license !== "creativeCommon" ||
        durationSeconds(video.contentDetails?.duration || "") < 20 * 60
      ) continue;

      return {
        videoId,
        videoTitle: candidate.snippet?.title || title,
        channelTitle: candidate.snippet?.channelTitle || "YouTube creator",
        watchUrl: "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId),
        embedUrl: "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(videoId) + "?autoplay=1&playsinline=1",
        license: "Creative Commons"
      };
    }

    return null;
  } catch {
    return null;
  }
}
