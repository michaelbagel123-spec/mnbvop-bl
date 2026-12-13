import type { PlaybackAudioVariant } from "@/lib/streaming/contracts";

type AniFlowTrack = {
  id?: unknown;
  lang?: unknown;
  name?: unknown;
  label?: unknown;
};

type AniFlowSource = {
  id?: unknown;
  server?: unknown;
  serverName?: unknown;
  language?: unknown;
  quality?: unknown;
  isHevc?: unknown;
  isHls?: unknown;
  videoUrl?: unknown;
  m3u8?: unknown;
  audioTracks?: unknown;
};

type AniFlowResponse = {
  success?: unknown;
  title?: unknown;
  year?: unknown;
  overview?: unknown;
  videoUrl?: unknown;
  m3u8?: unknown;
  streamUrl?: unknown;
  audioTracks?: unknown;
  sources?: unknown;
};

export type AniFlowPlayback = {
  playlistUrl: string;
  title: string;
  year: string;
  overview: string;
  audioVariants?: PlaybackAudioVariant[];
};

const DEFAULT_ANIFLOW_URL = "https://api.aniflow.cc";
const MAX_SOURCES = 40;

function apiBaseUrl(): URL | null {
  try {
    const value = process.env.ALFAMVIES_ANIFLOW_API_URL || DEFAULT_ANIFLOW_URL;
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
    url.pathname = url.pathname.replace(/\/+$/, "") + "/";
    return url;
  } catch {
    return null;
  }
}

export function aniFlowConfigured(): boolean {
  return apiBaseUrl() !== null;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function absoluteHttpsUrl(value: unknown, base: URL): string | null {
  const raw = stringValue(value);
  if (!raw || raw.length > 8192) return null;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function qualityScore(value: unknown): number {
  const match = stringValue(value).match(/(2160|1440|1080|720|576|480|360)p?/i);
  return match ? Number(match[1]) : 0;
}

function tracksFor(source: AniFlowSource): AniFlowTrack[] {
  return Array.isArray(source.audioTracks)
    ? source.audioTracks.filter((track): track is AniFlowTrack => Boolean(track) && typeof track === "object").slice(0, 24)
    : [];
}

function validLanguageCode(track: AniFlowTrack): string | null {
  const candidate = stringValue(track.lang) || stringValue(track.id);
  if (!/^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(candidate) || /^(und|unk|unknown)$/i.test(candidate)) return null;
  return candidate.toLowerCase();
}

function sourceLanguageVariant(source: AniFlowSource, url: string): PlaybackAudioVariant | null {
  const serverName = stringValue(source.serverName);
  // AniFlow appends a parenthesised language only when the upstream source
  // supplied an explicit language value. Do not infer a dub from a generic
  // server name or from a placeholder track.
  const explicitLabel = serverName.match(/\(([^()]{2,48})\)\s*$/)?.[1]?.trim();
  if (!explicitLabel) return null;

  const tracks = tracksFor(source);
  if (tracks.length !== 1) return null;
  const code = validLanguageCode(tracks[0]);
  if (!code) return null;

  const trackLabel = stringValue(tracks[0].label) || stringValue(tracks[0].name);
  const label = trackLabel && !/^(unknown|und)$/i.test(trackLabel) ? trackLabel : explicitLabel;
  return {
    language: code,
    label,
    delivery: "hls",
    url: withAudioPreference(url, code),
    mimeType: "application/vnd.apple.mpegurl",
    default: false
  };
}

function withAudioPreference(value: string, language: string): string {
  try {
    const url = new URL(value);
    url.searchParams.set("audio", language);
    return url.toString();
  } catch {
    return value;
  }
}

function sourceUrl(source: AniFlowSource, base: URL): string | null {
  const candidate = absoluteHttpsUrl(source.videoUrl, base) || absoluteHttpsUrl(source.m3u8, base);
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    return /\.m3u8(?:$|[?#])/i.test(parsed.href) || parsed.pathname.includes("/api/proxy/m3u8")
      ? candidate
      : null;
  } catch {
    return null;
  }
}

function candidateScore(source: AniFlowSource): number {
  const tracks = tracksFor(source).filter((track) => validLanguageCode(track));
  return tracks.length * 10000 + qualityScore(source.quality) - (source.isHevc === true ? 100 : 0);
}

/**
 * Resolve an exact TMDB movie or TV episode through the optional AniFlow
 * multi-audio API. The upstream source list is inspected for real HLS URLs.
 * Multiple alternate renditions in one manifest are left to HLS.js; when
 * upstream explicitly labels separate single-language streams, they become
 * switchable MANGO variants. Any API miss is non-fatal and keeps the normal
 * ALFAMVIES provider chain available.
 */
export async function resolveAniFlowPlayback(
  mediaType: "movie" | "tv",
  tmdbId: string,
  season = 1,
  episode = 1
): Promise<AniFlowPlayback | null> {
  if (!/^\d{1,12}$/.test(tmdbId)) return null;
  const base = apiBaseUrl();
  if (!base) return null;

  const endpoint = new URL(mediaType === "tv" ? "api/tv/play" : "api/movie/play", base);
  endpoint.searchParams.set("tmdb_id", tmdbId);
  if (mediaType === "tv") {
    endpoint.searchParams.set("season", String(Math.max(1, Math.trunc(season))));
    endpoint.searchParams.set("episode", String(Math.max(1, Math.trunc(episode))));
  }

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(4500)
    });
    if (!response.ok) return null;

    const payload = await response.json() as AniFlowResponse;
    if (payload.success !== true) return null;

    const rawSources = Array.isArray(payload.sources) ? payload.sources : [];
    const candidates = rawSources.slice(0, MAX_SOURCES).flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const source = value as AniFlowSource;
      const url = sourceUrl(source, base);
      return url ? [{ source, url }] : [];
    });

    // A single manifest with multiple audio renditions is the cleanest path:
    // HLS.js can switch these without reloading the video.
    const multiTrack = candidates
      .filter(({ source }) => tracksFor(source).filter((track) => validLanguageCode(track)).length > 1)
      .sort((a, b) => candidateScore(b.source) - candidateScore(a.source))[0];

    let selectedUrl: string | null = multiTrack?.url || null;
    let audioVariants: PlaybackAudioVariant[] | undefined;

    if (!selectedUrl) {
      const byLanguage = new Map<string, PlaybackAudioVariant>();
      for (const { source, url } of candidates) {
        const variant = sourceLanguageVariant(source, url);
        if (!variant) continue;
        const existing = byLanguage.get(variant.language);
        if (!existing || candidateScore(source) > (existing as PlaybackAudioVariant & { _score?: number })._score!) {
          byLanguage.set(variant.language, Object.assign(variant, { _score: candidateScore(source) }));
        }
      }

      const variants = Array.from(byLanguage.values());
      if (variants.length >= 2) {
        const defaultVariant = variants.find((variant) => variant.language === "en") || variants[0];
        audioVariants = variants.map((variant) => ({
          language: variant.language,
          label: variant.label,
          delivery: "hls" as const,
          url: variant.url,
          mimeType: variant.mimeType,
          default: variant.language === defaultVariant.language
        }));
        selectedUrl = defaultVariant.url;
      }
    }

    if (!selectedUrl) {
      const fallback = candidates.sort((a, b) => candidateScore(b.source) - candidateScore(a.source))[0];
      selectedUrl = fallback?.url || absoluteHttpsUrl(payload.m3u8 || payload.videoUrl || payload.streamUrl, base);
    }
    if (!selectedUrl) return null;

    // Audio variants point to alternate HLS files, while a single multi-audio
    // HLS stream exposes its language tracks directly to the ALFAMVIES player.
    return {
      playlistUrl: selectedUrl,
      title: stringValue(payload.title),
      year: stringValue(payload.year),
      overview: stringValue(payload.overview),
      audioVariants
    };
  } catch {
    return null;
  }
}
