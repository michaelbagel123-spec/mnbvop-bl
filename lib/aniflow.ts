type PlaybackAudioVariant = {
  language: string;
  label: string;
  delivery: "file" | "hls";
  url: string;
  mimeType: string;
  default: boolean;
};

type AniFlowTrack = {
  id?: unknown;
  lang?: unknown;
  name?: unknown;
  label?: unknown;
};

type AniFlowSource = {
  serverName?: unknown;
  quality?: unknown;
  isHevc?: unknown;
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
  } catch (error) {
    console.warn(
      "[MANGO/AniFlow] Resolver request failed:",
      error instanceof Error ? error.name : "UnknownError"
    );
    return null;
  }
}

export function aniFlowConfigured(): boolean {
  return apiBaseUrl() !== null;
}

function stringValue(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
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
  const candidates = [stringValue(track.lang), stringValue(track.id)].filter(Boolean);
  const candidate = candidates.find((value) =>
    /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/i.test(value) && !/^(und|unk|unknown)$/i.test(value)
  );
  if (!candidate) return null;

  const ISO_639_3_ALIASES: Record<string, string> = {
    eng: "en", ita: "it", deu: "de", ger: "de", fra: "fr", fre: "fr",
    spa: "es", rus: "ru", jpn: "ja", por: "pt", nld: "nl", dut: "nl",
    zho: "zh", chi: "zh", kor: "ko", hin: "hi", tam: "ta", tel: "te",
    ara: "ar", tur: "tr", pol: "pl", hun: "hu", swe: "sv", dan: "da",
    nor: "no", fin: "fi", ces: "cs", cze: "cs", ukr: "uk", ell: "el",
    gre: "el", tha: "th", vie: "vi", ind: "id"
  };
  const normalized = candidate.toLowerCase();
  const primary = normalized.split("-")[0];
  return (ISO_639_3_ALIASES[primary] || primary) +
    (normalized.includes("-") ? "-" + normalized.split("-").slice(1).join("-") : "");
}

function languageLabelMatchesCode(label: string, language: string): boolean {
  const normalize = (value: string) => value.toLocaleLowerCase().replace(/[^a-z]/g, "");
  try {
    const displayName = new Intl.DisplayNames(["en"], { type: "language" })
      .of(language.split("-")[0]);
    if (!displayName) return false;
    const expected = normalize(displayName);
    const actual = normalize(label);
    return Boolean(expected && actual && (actual.includes(expected) || expected.includes(actual)));
  } catch {
    return false;
  }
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
  for (const raw of [source.videoUrl, source.m3u8]) {
    const candidate = absoluteHttpsUrl(raw, base);
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (/\.m3u8(?:$|[?#])/i.test(parsed.href) || parsed.pathname.includes("/api/proxy/m3u8")) {
        return candidate;
      }
    } catch {
      // Try the next URL field.
    }
  }
  return null;
}

function sourceLanguageVariant(source: AniFlowSource, url: string): PlaybackAudioVariant | null {
  const serverName = stringValue(source.serverName);
  // AniFlow appends a parenthesised language only when the upstream stream
  // explicitly supplied one. Do not infer a dub from a generic server name.
  const explicitLabel = serverName.match(/\(([^()]{2,48})\)\s*$/)?.[1]?.trim();
  if (!explicitLabel) return null;

  const tracks = tracksFor(source);
  if (tracks.length !== 1) return null;
  const code = validLanguageCode(tracks[0]);
  if (!code || !languageLabelMatchesCode(explicitLabel, code)) return null;

  const label = explicitLabel;
  return {
    language: code,
    label,
    delivery: "hls",
    url: withAudioPreference(url, code),
    mimeType: "application/vnd.apple.mpegurl",
    default: false
  };
}

function candidateScore(source: AniFlowSource): number {
  const tracks = tracksFor(source).filter((track) => validLanguageCode(track));
  return tracks.length * 10000 + qualityScore(source.quality) - (source.isHevc === true ? 100 : 0);
}

/**
 * Resolve an exact TMDB movie or TV episode through the configurable AniFlow
 * multi-audio API. Multiple audio renditions inside one manifest are left to
 * HLS.js. Separately labelled single-language HLS streams become MANGO
 * variants. An API miss is non-fatal and preserves the normal provider chain.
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
      signal: AbortSignal.timeout(7000)
    });
    if (!response.ok) {
      console.info("[MANGO/AniFlow] Upstream returned HTTP", response.status);
      return null;
    }

    const payload = await response.json() as AniFlowResponse;
    if (payload.success !== true) {
      console.info("[MANGO/AniFlow] No upstream stream result for", mediaType);
      return null;
    }

    const rawSources = Array.isArray(payload.sources) ? payload.sources : [];
    const candidates = rawSources.slice(0, MAX_SOURCES).flatMap((value) => {
      if (!value || typeof value !== "object") return [];
      const source = value as AniFlowSource;
      const url = sourceUrl(source, base);
      return url ? [{ source, url }] : [];
    });

    // Prefer a single HLS master that has multiple genuine manifest tracks.
    const multiTrack = candidates
      .filter(({ source }) => tracksFor(source).filter((track) => validLanguageCode(track)).length > 1)
      .sort((a, b) => candidateScore(b.source) - candidateScore(a.source))[0];

    let selectedUrl: string | null = multiTrack?.url || null;
    let audioVariants: PlaybackAudioVariant[] | undefined;

    if (!selectedUrl) {
      const byLanguage = new Map<string, { variant: PlaybackAudioVariant; score: number }>();
      for (const { source, url } of candidates) {
        const variant = sourceLanguageVariant(source, url);
        if (!variant) continue;
        const score = candidateScore(source);
        const existing = byLanguage.get(variant.language);
        if (!existing || score > existing.score) {
          byLanguage.set(variant.language, { variant, score });
        }
      }

      const variants = Array.from(byLanguage.values(), (entry) => entry.variant);
      if (variants.length >= 2) {
        const defaultVariant = variants.find((variant) => variant.language === "en") || variants[0];
        audioVariants = variants.map((variant) => ({
          language: variant.language,
          label: variant.label,
          delivery: "hls",
          url: variant.url,
          mimeType: variant.mimeType,
          default: variant.language === defaultVariant.language
        }));
        selectedUrl = defaultVariant.url;
      }
    }

    if (!selectedUrl) {
      const fallback = candidates.sort((a, b) => candidateScore(b.source) - candidateScore(a.source))[0];
      const topLevelHlsUrl = sourceUrl({
        videoUrl: payload.m3u8,
        m3u8: payload.videoUrl || payload.streamUrl
      }, base);
      selectedUrl = fallback?.url || topLevelHlsUrl;
    }
    if (!selectedUrl) {
      console.info("[MANGO/AniFlow] No usable HLS URL in upstream response for", mediaType, "sources:", candidates.length);
      return null;
    }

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
