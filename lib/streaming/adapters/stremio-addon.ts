import type {
  EntertainmentCategory,
  PlaybackContext,
  ResolvedPlayback,
  StreamingCatalogueItem,
  StreamingProviderAdapter
} from "@/lib/streaming/contracts";
import { regionCode } from "@/lib/tmdb";

type AddonConfig = {
  id: string;
  name: string;
  manifestUrl: URL;
  baseUrl: URL;
  allowedHosts: Set<string>;
  rightsReference: string;
  territories: string[];
};

type AddonManifest = {
  id?: string;
  name?: string;
  catalogs?: Array<{
    type?: string;
    id?: string;
    name?: string;
    extra?: Array<{ name?: string; isRequired?: boolean }>;
  }>;
};

type StremioMeta = {
  id?: string;
  type?: string;
  name?: string;
  releaseInfo?: string;
  year?: number | string;
  description?: string;
  overview?: string;
  poster?: string;
};

type StremioStream = {
  name?: string;
  title?: string;
  url?: string;
  type?: string;
  behaviorHints?: { mimeType?: string };
};

type CacheEntry = { expiresAt: number; value: unknown };

const MAX_ADDONS = 4;
const MAX_JSON_BYTES = 1_500_000;
const REQUEST_TIMEOUT_MS = 7_000;
const manifestCache = new Map<string, CacheEntry>();
const catalogueCache = new Map<string, CacheEntry>();
const itemCache = new Map<string, { item: StreamingCatalogueItem; expiresAt: number }>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function parseAddonConfig(): AddonConfig[] {
  if (process.env.ALFAMVIES_STREMIO_ADDONS_REVIEWED !== "true") return [];
  const raw = process.env.ALFAMVIES_STREMIO_ADDONS_JSON || "";
  if (!raw || raw.length > 24_000) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const region = (process.env.STREAMING_REGION || regionCode() || "IT").toUpperCase();
  const result: AddonConfig[] = [];

  for (const value of parsed.slice(0, MAX_ADDONS)) {
    if (!isRecord(value) || value.operatorApproved !== true) continue;
    const id = cleanText(value.id, 48);
    const name = cleanText(value.name, 100);
    const manifestRaw = cleanText(value.manifestUrl, 2048);
    const rightsReference = cleanText(value.rightsReference, 200);
    const territories = Array.isArray(value.territories)
      ? value.territories.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.toUpperCase())
      : [];

    if (!/^[a-zA-Z0-9._-]{1,48}$/.test(id) || !name || !rightsReference || !territories.length) continue;
    if (!territories.includes("*") && !territories.includes("WORLDWIDE") && !territories.includes(region)) continue;

    const rawHosts = Array.isArray(value.allowedHosts)
      ? value.allowedHosts.filter((entry): entry is string => typeof entry === "string")
      : [];
    const allowedHosts = new Set(
      rawHosts.map((host) => host.trim().toLowerCase()).filter((host) =>
        host.length <= 253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(host)
      )
    );

    try {
      const manifestUrl = new URL(manifestRaw);
      if (manifestUrl.protocol !== "https:" || manifestUrl.username || manifestUrl.password) continue;
      if (!allowedHosts.has(manifestUrl.hostname.toLowerCase())) continue;
      if (!allowedHosts.size) continue;
      const baseUrl = new URL("./", manifestUrl);
      result.push({
        id,
        name,
        manifestUrl,
        baseUrl,
        allowedHosts,
        rightsReference,
        territories
      });
    } catch {
      continue;
    }
  }

  return result;
}

export function stremioAddonConfigured(): boolean {
  return parseAddonConfig().length > 0;
}

function allowedUrl(raw: unknown, hosts: Set<string>): URL | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (!hosts.has(url.hostname.toLowerCase())) return null;
    return url;
  } catch {
    return null;
  }
}

async function fetchJson(url: URL, hosts: Set<string>): Promise<unknown | null> {
  if (!allowedUrl(url.toString(), hosts)) return null;

  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "ALFAMVIES/1.0 Stremio-addon-adapter"
      },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });

    // Redirects are rejected so a provider cannot redirect the server to an arbitrary host.
    if (!response.ok || response.status >= 300 || !response.body) return null;
    const declaredLength = Number(response.headers.get("content-length") || "0");
    if (declaredLength > MAX_JSON_BYTES) return null;

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let body = "";
    let bytes = 0;

    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_JSON_BYTES) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    body += decoder.decode();
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

async function cachedJson(
  cache: Map<string, CacheEntry>,
  key: string,
  url: URL,
  hosts: Set<string>,
  ttlMs: number
): Promise<unknown | null> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const value = await fetchJson(url, hosts);
  if (value === null) return null;
  if (cache.size > 80) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

async function loadManifest(addon: AddonConfig): Promise<AddonManifest | null> {
  const value = await cachedJson(
    manifestCache,
    addon.manifestUrl.toString(),
    addon.manifestUrl,
    addon.allowedHosts,
    5 * 60_000
  );
  if (!isRecord(value) || !Array.isArray(value.catalogs)) return null;
  return value as AddonManifest;
}

function getCatalogUrl(addon: AddonConfig, type: string, catalogId: string, query: string): URL | null {
  try {
    const url = new URL("catalog/" + encodeURIComponent(type) + "/" + encodeURIComponent(catalogId) + ".json", addon.baseUrl);
    url.searchParams.set("search", query);
    return allowedUrl(url.toString(), addon.allowedHosts) ? url : null;
  } catch {
    return null;
  }
}

function getMetaYear(meta: StremioMeta): string {
  const candidate = typeof meta.year === "number" || typeof meta.year === "string"
    ? String(meta.year)
    : cleanText(meta.releaseInfo, 80);
  const match = candidate.match(/\b(?:19|20)\d{2}\b/);
  return match?.[0] || "";
}

function mapCategory(category: EntertainmentCategory): "movie" | "series" | null {
  if (category === "movie") return "movie";
  if (category === "series") return "series";
  return null;
}

function makeItemId(addonId: string, type: "movie" | "series", metaId: string): string {
  return "stremio:" + addonId + ":" + type + ":" + encodeURIComponent(metaId);
}

async function getMeta(addon: AddonConfig, type: "movie" | "series", metaId: string): Promise<StremioMeta | null> {
  try {
    const url = new URL("meta/" + type + "/" + encodeURIComponent(metaId) + ".json", addon.baseUrl);
    const value = await cachedJson(
      catalogueCache,
      "meta:" + url.toString(),
      url,
      addon.allowedHosts,
      3 * 60_000
    );
    if (!isRecord(value) || !isRecord(value.meta)) return null;
    return value.meta as StremioMeta;
  } catch {
    return null;
  }
}

function getStreamUrl(stream: StremioStream, hosts: Set<string>): { url: string; delivery: "file" | "hls"; mimeType: string } | null {
  const url = allowedUrl(stream.url, hosts);
  if (!url) return null;

  const mimeType = cleanText(stream.type, 100) || cleanText(stream.behaviorHints?.mimeType, 100);
  const path = url.pathname.toLowerCase();

  if (path.endsWith(".m3u8") || /mpegurl/i.test(mimeType)) {
    return { url: url.toString(), delivery: "hls", mimeType: "application/vnd.apple.mpegurl" };
  }
  if (path.endsWith(".mp4") || mimeType === "video/mp4") {
    return { url: url.toString(), delivery: "file", mimeType: "video/mp4" };
  }
  if (path.endsWith(".webm") || mimeType === "video/webm") {
    return { url: url.toString(), delivery: "file", mimeType: "video/webm" };
  }

  // Torrent hashes, magnets, external pages, DASH and opaque embeds are intentionally not resolved.
  return null;
}

export const stremioAddonAdapter: StreamingProviderAdapter = {
  id: "stremio-addons",
  name: "Operator-allowlisted Stremio add-ons",
  categories: ["movie", "series"],
  configured: stremioAddonConfigured,

  async search(query, category, limit = 8): Promise<StreamingCatalogueItem[]> {
    const clean = query.trim().slice(0, 100);
    const type = mapCategory(category);
    if (!clean || !type) return [];

    const addons = parseAddonConfig();
    if (!addons.length) return [];

    const results: StreamingCatalogueItem[] = [];
    const resultLimit = Math.min(4, Math.max(1, limit));
    const seen = new Set<string>();

    // Sequential provider calls keep third-party load bounded and predictable.
    for (const addon of addons) {
      if (results.length >= resultLimit) break;
      const manifest = await loadManifest(addon);
      const catalogs = (manifest?.catalogs || []).filter((catalog) => {
        if (catalog.type !== type || !cleanText(catalog.id, 100)) return false;
        return Array.isArray(catalog.extra) && catalog.extra.some((extra) => extra.name === "search");
      });

      for (const catalog of catalogs.slice(0, 1)) {
        if (results.length >= resultLimit) break;
        const catalogId = cleanText(catalog.id, 100);
        const url = getCatalogUrl(addon, type, catalogId, clean);
        if (!url) continue;

        const value = await cachedJson(
          catalogueCache,
          "catalog:" + url.toString(),
          url,
          addon.allowedHosts,
          3 * 60_000
        );
        const metas = isRecord(value) && Array.isArray(value.metas) ? value.metas : [];

        for (const rawMeta of metas) {
          if (results.length >= resultLimit || !isRecord(rawMeta)) break;
          const meta = rawMeta as StremioMeta;
          const metaId = cleanText(meta.id, 512);
          const title = cleanText(meta.name, 240);
          if (!metaId || !title || (meta.type && meta.type !== type)) continue;

          const id = makeItemId(addon.id, type, metaId);
          if (seen.has(id)) continue;
          seen.add(id);

          const item: StreamingCatalogueItem = {
            id,
            providerId: "stremio-addons",
            category,
            mediaType: type === "series" ? "tv" : "movie",
            title,
            year: getMetaYear(meta),
            overview: cleanText(meta.description || meta.overview, 3000),
            poster: allowedUrl(meta.poster, addon.allowedHosts)?.toString() || null,
            // A catalogue hit is not proof that its stream route resolves for this title/episode.
            playbackAvailable: false,
            rightsBasis: "operator-managed-catalogue"
          };
          if (itemCache.size > 160) {
            const oldest = itemCache.keys().next().value;
            if (oldest) itemCache.delete(oldest);
          }
          itemCache.set(id, { item, expiresAt: Date.now() + 10 * 60_000 });
          results.push(item);
        }

        if (results.length > 0) break;
      }
    }

    return results;
  },

  async resolve(id: string, context?: PlaybackContext): Promise<ResolvedPlayback | null> {
    const match = /^stremio:([a-zA-Z0-9._-]{1,48}):(movie|series):(.+)$/.exec(id);
    if (!match) return null;

    const addonId = match[1];
    const type = match[2] as "movie" | "series";
    let metaId = "";
    try {
      metaId = decodeURIComponent(match[3]);
    } catch {
      return null;
    }
    if (!metaId || metaId.length > 512 || /[\u0000-\u001f]/.test(metaId)) return null;

    const addon = parseAddonConfig().find((candidate) => candidate.id === addonId);
    if (!addon) return null;

    const cachedEntry = itemCache.get(id);
    const cachedItem = cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry : undefined;
    if (cachedEntry && !cachedItem) itemCache.delete(id);
    const meta = cachedItem ? null : await getMeta(addon, type, metaId);
    const title = cachedItem?.item.title || cleanText(meta?.name, 240) || metaId;
    const year = cachedItem?.item.year || (meta ? getMetaYear(meta) : "");
    const overview = cachedItem?.item.overview || cleanText(meta?.description || meta?.overview, 3000);
    const poster = cachedItem?.item.poster || allowedUrl(meta?.poster, addon.allowedHosts)?.toString() || null;

    const season = Math.min(9999, Math.max(1, Math.floor(context?.season || 1)));
    const episode = Math.min(9999, Math.max(1, Math.floor(context?.episode || 1)));
    const streamId = type === "series" ? metaId + ":" + season + ":" + episode : metaId;

    let streamUrl: URL;
    try {
      streamUrl = new URL("stream/" + type + "/" + encodeURIComponent(streamId) + ".json", addon.baseUrl);
    } catch {
      return null;
    }
    const value = await fetchJson(streamUrl, addon.allowedHosts);
    const streams = isRecord(value) && Array.isArray(value.streams) ? value.streams : [];

    for (const rawStream of streams) {
      if (!isRecord(rawStream)) continue;
      const resolved = getStreamUrl(rawStream as StremioStream, addon.allowedHosts);
      if (!resolved) continue;

      return {
        providerId: "stremio-addons",
        itemId: id,
        delivery: resolved.delivery,
        url: resolved.url,
        mimeType: resolved.mimeType,
        title,
        year,
        overview,
        poster,
        rightsBasis: "operator-managed-catalogue",
        referenceUrl: addon.manifestUrl.toString(),
        licenseName: "Operator-reviewed source entitlement: " + addon.rightsReference,
        mediaType: type === "series" ? "tv" : "movie"
      };
    }

    return null;
  }
};
