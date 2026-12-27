import { regionCode } from "@/lib/tmdb";
import type { CaptionTrack, DrmPlayback, EntertainmentCategory, HumanDubTrack, PlaybackContext, ResolvedPlayback, StreamingCatalogueItem, StreamingProviderAdapter } from "@/lib/streaming/contracts";

type PartnerId = "sofast" | "fast-channels-tv" | "vubiquity" | "pluto-tv";
type PartnerEntry = {
  id: string;
  category: EntertainmentCategory;
  mediaType: "movie" | "tv" | "live";
  title: string;
  year: string;
  season?: number;
  episode?: number;
  episodeTitle?: string;
  overview: string;
  poster: string | null;
  playback: { delivery: "file" | "hls" | "dash"; url: string; mimeType: string; drm?: DrmPlayback };
  referenceUrl: string;
  captions?: CaptionTrack[];
  humanDubs?: HumanDubTrack[];
  audioLanguages?: string[];
  rights: { reference: string; territories: string[]; operatorApproved: true; validFrom?: string; validUntil?: string; attribution?: string };
  advertising: { mode: "none"; supplierAttested: true; reference: string };
};
type Feed = { schemaVersion: 1; providerId: PartnerId; entries: unknown[] };
const PROVIDERS = new Set<PartnerId>(["sofast", "fast-channels-tv", "vubiquity", "pluto-tv"]);
const CATEGORIES = new Set<EntertainmentCategory>(["movie", "series", "anime", "cartoon", "documentary", "live-tv", "sports"]);
const MAX_FEED_BYTES = 8 * 1024 * 1024;

const FEED_CACHE_TTL_MS = 8_000;
let feedCache: { expiresAt: number; entries: PartnerEntry[] } | null = null;
let feedRequest: Promise<PartnerEntry[]> | null = null;

function config() {
  const providerId = process.env.ALFAMVIES_PARTNER_PROVIDER_ID || "";
  const feedUrlValue = process.env.ALFAMVIES_PARTNER_FEED_URL || "";
  const token = process.env.ALFAMVIES_PARTNER_FEED_TOKEN || "";
  const entitlementsReviewed = process.env.ALFAMVIES_PARTNER_ENTITLEMENTS_REVIEWED === "true";
  const allowedHosts = new Set((process.env.ALFAMVIES_PARTNER_ALLOWED_HOSTS || "").split(",").map((host) => host.trim().toLowerCase()).filter(Boolean));
  if (!PROVIDERS.has(providerId as PartnerId) || !feedUrlValue || !token || !allowedHosts.size || !entitlementsReviewed) return null;
  try {
    const feedUrl = new URL(feedUrlValue);
    if (feedUrl.protocol !== "https:" || feedUrl.username || feedUrl.password || !allowedHosts.has(feedUrl.hostname.toLowerCase())) return null;
    return { providerId: providerId as PartnerId, feedUrl, token, allowedHosts };
  } catch { return null; }
}

export function partnerFeedProviderId(): PartnerId | null { return config()?.providerId || null; }
export function partnerFeedConfigured(): boolean { return config() !== null; }

function allowedUrl(value: unknown, hosts: Set<string>): string | null {
  if (typeof value !== "string" || value.length > 4096) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || !hosts.has(url.hostname.toLowerCase())) return null;
    return url.toString();
  } catch { return null; }
}

function dateAllowed(value: unknown, now: number, lower: boolean): boolean {
  if (value === undefined || value === null || value === "") return true;
  if (typeof value !== "string") return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && (lower ? now >= time : now <= time);
}

function parseEntry(value: unknown, hosts: Set<string>): PartnerEntry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const playback = raw.playback as Record<string, unknown> | undefined;
  const rights = raw.rights as Record<string, unknown> | undefined;
  if (typeof raw.id !== "string" || !/^[a-zA-Z0-9._:-]{1,128}$/.test(raw.id)) return null;
  if (typeof raw.category !== "string" || !CATEGORIES.has(raw.category as EntertainmentCategory)) return null;
  if (!["movie", "tv", "live"].includes(String(raw.mediaType))) return null;
  if (typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 240) return null;
  if (typeof raw.overview !== "string" || raw.overview.length > 3000 || !playback || !rights) return null;
  const delivery = playback.delivery;
  const url = allowedUrl(playback.url, hosts);
  const referenceUrl = allowedUrl(raw.referenceUrl, hosts);
  const mimeType = typeof playback.mimeType === "string" ? playback.mimeType : "";
  if (!url || !referenceUrl) return null;
  if (delivery !== "file" && delivery !== "hls" && delivery !== "dash") return null;
  if (delivery === "file" && !["video/mp4", "video/webm"].includes(mimeType)) return null;
  if (delivery === "hls" && !["application/vnd.apple.mpegurl", "application/x-mpegURL"].includes(mimeType)) return null;
  if (delivery === "hls" && !/\.m3u8(?:$|[?#])/i.test(url)) return null;
  if (delivery === "dash" && (mimeType !== "application/dash+xml" || !/\.mpd(?:$|[?#])/i.test(url))) return null;

  let drm: DrmPlayback | undefined;
  if (playback.drm !== undefined) {
    if (!playback.drm || typeof playback.drm !== "object") return null;
    const rawDrm = playback.drm as Record<string, unknown>;
    const licenseUrl = allowedUrl(rawDrm.licenseUrl, hosts);
    if (rawDrm.system !== "widevine" || !licenseUrl) return null;
    drm = { system: "widevine", licenseUrl };
  }
  if (rights.operatorApproved !== true) return null;
  const advertising = raw.advertising as Record<string, unknown> | undefined;
  if (!advertising || advertising.mode !== "none" || advertising.supplierAttested !== true ||
      typeof advertising.reference !== "string" || !advertising.reference.trim() || advertising.reference.length > 200) return null;
  if (typeof rights.reference !== "string" || !rights.reference.trim() || rights.reference.length > 200) return null;
  if (!Array.isArray(rights.territories) || !rights.territories.every((item) => typeof item === "string")) return null;
  const territories = rights.territories.map((item) => item.toUpperCase());
  if (!territories.includes("*") && !territories.includes("WORLDWIDE") && !territories.includes(regionCode().toUpperCase())) return null;
  const now = Date.now();
  if (!dateAllowed(rights.validFrom, now, true) || !dateAllowed(rights.validUntil, now, false)) return null;
  const category = raw.category as EntertainmentCategory;
  const mediaType = raw.mediaType as PartnerEntry["mediaType"];
  const season = typeof raw.season === "number" && Number.isInteger(raw.season) && raw.season >= 1 && raw.season <= 9999
    ? raw.season : undefined;
  const episode = typeof raw.episode === "number" && Number.isInteger(raw.episode) && raw.episode >= 1 && raw.episode <= 9999
    ? raw.episode : undefined;
  if (mediaType === "tv" && (season === undefined || episode === undefined)) return null;
  if (mediaType !== "tv" && (season !== undefined || episode !== undefined)) return null;
  if (raw.captions !== undefined && !Array.isArray(raw.captions)) return null;
  const rawCaptions = Array.isArray(raw.captions) ? raw.captions : [];
  if (rawCaptions.length > 12) return null;
  const captions: CaptionTrack[] = [];
  for (const value of rawCaptions) {
    if (!value || typeof value !== "object") return null;
    const caption = value as Record<string, unknown>;
    const language = typeof caption.language === "string" ? caption.language.trim() : "";
    const label = typeof caption.label === "string" ? caption.label.trim().slice(0, 80) : "";
    const captionUrl = allowedUrl(caption.url, hosts);
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) ||
        !label || caption.format !== "vtt" || !captionUrl) return null;
    captions.push({ language, label, format: "vtt", url: captionUrl });
  }

  if (raw.humanDubs !== undefined && !Array.isArray(raw.humanDubs)) return null;
  const rawHumanDubs = Array.isArray(raw.humanDubs) ? raw.humanDubs : [];
  if (rawHumanDubs.length > 32) return null;
  const humanDubs: HumanDubTrack[] = [];
  const humanDubKeys = new Set<string>();
  for (const value of rawHumanDubs) {
    if (!value || typeof value !== "object") return null;
    const dub = value as Record<string, unknown>;
    const language = typeof dub.language === "string" ? dub.language.trim() : "";
    const label = typeof dub.label === "string" ? dub.label.trim() : "";
    const renditionName = typeof dub.renditionName === "string" ? dub.renditionName.trim() : "";
    const rightsReference = typeof dub.rightsReference === "string" ? dub.rightsReference.trim() : "";
    if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language) ||
        !label || label.length > 80 ||
        !renditionName || renditionName.length > 120 ||
        dub.recordingType !== "human-recorded" ||
        !rightsReference || rightsReference.length > 200) return null;
    const key = language.toLowerCase();
    if (humanDubKeys.has(key)) return null;
    humanDubKeys.add(key);
    humanDubs.push({ language, label, renditionName, recordingType: "human-recorded", rightsReference });
  }

  const rawAudioLanguages = raw.audioLanguages === undefined ? [] : raw.audioLanguages;
  if (!Array.isArray(rawAudioLanguages) || rawAudioLanguages.length > 24) return null;
  const audioLanguages = new Set<string>();
  for (const value of rawAudioLanguages) {
    if (typeof value !== "string" || !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value.trim())) return null;
    audioLanguages.add(value.trim().toLowerCase().split("-")[0]);
  }
  for (const dub of humanDubs) {
    audioLanguages.add(dub.language.trim().toLowerCase().split("-")[0]);
  }
  const hasItalianAudio = [...audioLanguages].some((language) =>
    language === "it" || language === "ita" || language === "italian" || language === "italiano"
  );
  if (!hasItalianAudio) return null;

  if ((category === "live-tv" || category === "sports") && (mediaType !== "live" || delivery !== "hls")) return null;
  if (category !== "live-tv" && category !== "sports" && mediaType === "live") return null;
  return {
    id: raw.id, category, mediaType,
    title: raw.title.trim(),
    year: typeof raw.year === "string" && /^\d{4}$/.test(raw.year) ? raw.year : "",
    season,
    episode,
    episodeTitle: typeof raw.episodeTitle === "string" ? raw.episodeTitle.trim().slice(0, 240) : undefined,
    overview: raw.overview,
    poster: allowedUrl(raw.poster, hosts),
    playback: { delivery, url, mimeType, drm },
    referenceUrl,
    captions: captions.length ? captions : undefined,
    humanDubs: humanDubs.length ? humanDubs : undefined,
    audioLanguages: [...audioLanguages],
    rights: {
      reference: rights.reference.trim(), territories, operatorApproved: true,
      validFrom: typeof rights.validFrom === "string" ? rights.validFrom : undefined,
      validUntil: typeof rights.validUntil === "string" ? rights.validUntil : undefined,
      attribution: typeof rights.attribution === "string" ? rights.attribution.slice(0, 500) : undefined
    },
    advertising: { mode: "none", supplierAttested: true, reference: advertising.reference.trim() }
  };
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<string | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const result = await reader.read();
    if (result.done) break;
    totalBytes += result.value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(result.value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

async function fetchFeedUncached(): Promise<PartnerEntry[]> {
  const settings = config();
  if (!settings) return [];
  try {
    let requestUrl = settings.feedUrl;
    let response: Response | null = null;
    for (let hop = 0; hop <= 3; hop += 1) {
      response = await fetch(requestUrl, {
        headers: {
          ...(requestUrl.hostname === settings.feedUrl.hostname
            ? { Authorization: "Bearer " + settings.token } : {}),
          Accept: "application/json",
          "User-Agent": "ALFAMVIES/1.0 partner-feed"
        },
        cache: "no-store", signal: AbortSignal.timeout(10000), redirect: "manual"
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get("location");
      if (!location || hop === 3) return [];
      const nextUrl = new URL(location, requestUrl);
      if (nextUrl.protocol !== "https:" || nextUrl.username || nextUrl.password ||
          !settings.allowedHosts.has(nextUrl.hostname.toLowerCase())) return [];
      // Never forward the supplier bearer token to another host.
      if (nextUrl.hostname.toLowerCase() !== settings.feedUrl.hostname.toLowerCase()) return [];
      requestUrl = nextUrl;
    }
    if (!response?.ok || response.status >= 300) return [];
    const length = Number(response.headers.get("content-length") || "0");
    if (length > MAX_FEED_BYTES) return [];
    // Enforce the limit while streaming; Content-Length may be missing or false.
    const body = await readLimitedBody(response, MAX_FEED_BYTES);
    if (body === null) return [];
    const feed = JSON.parse(body) as Partial<Feed>;
    if (feed.schemaVersion !== 1 || feed.providerId !== settings.providerId || !Array.isArray(feed.entries)) return [];
    return feed.entries.map((entry) => parseEntry(entry, settings.allowedHosts)).filter((entry): entry is PartnerEntry => entry !== null);
  } catch { return []; }
}

async function loadFeed(): Promise<PartnerEntry[]> {
  if (feedCache && feedCache.expiresAt > Date.now()) return feedCache.entries;
  if (feedRequest) return feedRequest;

  feedRequest = fetchFeedUncached()
    .then((entries) => {
      // Keep a short in-memory snapshot so search and resolve share one feed
      // request. Short expiry limits the stale-rights window.
      feedCache = { entries, expiresAt: Date.now() + FEED_CACHE_TTL_MS };
      return entries;
    })
    .finally(() => {
      feedRequest = null;
    });
  return feedRequest;
}

export const partnerFeedAdapter: StreamingProviderAdapter = {
  id: "partner-feed",
  name: "Authorised partner feed",
  categories: Array.from(CATEGORIES),
  configured: partnerFeedConfigured,
  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    if (!partnerFeedConfigured() || !CATEGORIES.has(category) || !query.trim()) return [];
    const term = query.toLocaleLowerCase().trim();
    const entries = await loadFeed();
    const unique = new Map<string, PartnerEntry>();
    for (const entry of entries) {
      if (entry.category === category && entry.title.toLocaleLowerCase().includes(term) && !unique.has(entry.id)) {
        unique.set(entry.id, entry);
      }
    }
    return Array.from(unique.values())
      .slice(0, Math.max(1, Math.min(20, limit)))
      .map((entry) => ({
        id: "partner:" + partnerFeedProviderId() + ":" + entry.id, providerId: "partner-feed",
        category: entry.category, mediaType: entry.mediaType, title: entry.title, year: entry.year,
        overview: entry.overview, poster: entry.poster, playbackAvailable: true, rightsBasis: "operator-managed-catalogue" as const
      }));
  },
  async resolve(id, context?: PlaybackContext): Promise<ResolvedPlayback | null> {
    const match = /^partner:(sofast|fast-channels-tv|vubiquity|pluto-tv):([a-zA-Z0-9._:-]{1,128})$/.exec(id);
    if (!match || !partnerFeedConfigured() || match[1] !== partnerFeedProviderId()) return null;
    const wantedSeason = Math.min(9999, Math.max(1, Math.floor(context?.season || 1)));
    const wantedEpisode = Math.min(9999, Math.max(1, Math.floor(context?.episode || 1)));
    const entry = (await loadFeed()).find((candidate) =>
      candidate.id === match[2] &&
      (candidate.mediaType !== "tv" || (candidate.season === wantedSeason && candidate.episode === wantedEpisode))
    );
    if (!entry) return null;
    return {
      providerId: "partner-feed", itemId: entry.id, adPolicy: "ad-free-attested", delivery: entry.playback.delivery, url: entry.playback.url,
      mimeType: entry.playback.mimeType, drm: entry.playback.drm, title: entry.episodeTitle || entry.title, year: entry.year, overview: entry.overview, poster: entry.poster,
      mediaType: entry.mediaType,
      rightsBasis: "operator-managed-catalogue", referenceUrl: entry.referenceUrl,
      licenseName: "Partner entitlement: " + entry.rights.reference, attribution: entry.rights.attribution,
      captions: entry.captions,
      humanDubs: entry.humanDubs,
      audioLanguages: entry.audioLanguages
    };
  }
};