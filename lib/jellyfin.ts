export type JellyfinMediaStream = {
  Type?: string;
  Codec?: string;
  Language?: string;
  DisplayTitle?: string;
  IsExternal?: boolean;
  Index?: number;
  IsDefault?: boolean;
};

export type JellyfinItem = {
  Id: string;
  Name?: string;
  OriginalTitle?: string;
  Type?: string;
  ProductionYear?: number;
  Overview?: string;
  CommunityRating?: number;
  Genres?: string[];
  OriginalLanguage?: string;
  RunTimeTicks?: number;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  ImageTags?: { Primary?: string };
  MediaSources?: Array<{ Id?: string; MediaStreams?: JellyfinMediaStream[] }>;
};

type JellyfinItemsResponse = { Items?: JellyfinItem[] };
type JellyfinConfig = { baseUrl: URL; apiKey: string; userId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function config(): JellyfinConfig | null {
  const server = process.env.JELLYFIN_SERVER_URL?.trim();
  const apiKey = process.env.JELLYFIN_API_KEY?.trim();
  const userId = process.env.JELLYFIN_USER_ID?.trim();
  if (!server || !apiKey || !userId || !UUID.test(userId)) return null;

  try {
    const baseUrl = new URL(server);
    if (!["http:", "https:"].includes(baseUrl.protocol) ||
        baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) return null;
    baseUrl.pathname = baseUrl.pathname.replace(/\/+$/, "");
    return { baseUrl, apiKey, userId };
  } catch {
    return null;
  }
}

export function jellyfinConfigured(): boolean {
  return Boolean(config());
}

function apiUrl(path: string, params: Record<string, string> = {}): URL {
  const settings = config();
  if (!settings) throw new Error("Jellyfin is not configured.");

  const prefix = settings.baseUrl.pathname.replace(/\/+$/, "");
  const cleanPath = path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
  const url = new URL(prefix + "/" + cleanPath, settings.baseUrl.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}

function authHeaders(extra?: HeadersInit): Headers {
  const settings = config();
  if (!settings) throw new Error("Jellyfin is not configured.");

  const headers = new Headers(extra);
  headers.set("Accept", headers.get("Accept") || "application/json");
  // Credentials are added only by server-side requests and never sent to the browser.
  headers.set("ApiKey", settings.apiKey);
  headers.set("X-Emby-Token", settings.apiKey);
  headers.set(
    "Authorization",
    'MediaBrowser Client="ALFAMVIES", Device="Server", DeviceId="alfamvies-server", Version="1.0.0", Token="' +
      settings.apiKey.replace(/["\\]/g, "") + '"'
  );
  return headers;
}

async function jellyfinGet<T>(
  path: string,
  params: Record<string, string> = {}
): Promise<T | null> {
  try {
    const response = await fetch(apiUrl(path, params), {
      method: "GET",
      headers: authHeaders(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

type JellyfinPlaybackInfo = {
  MediaSources?: Array<{
    Id?: string;
    SupportsDirectPlay?: boolean;
    SupportsDirectStream?: boolean;
    SupportsTranscoding?: boolean;
  }>;
  PlaySessionId?: string;
  ErrorCode?: string;
};

async function getJellyfinPlaybackInfo(itemId: string): Promise<JellyfinPlaybackInfo | null> {
  const settings = config();
  if (!settings || !UUID.test(itemId)) return null;

  try {
    const response = await fetch(
      apiUrl("Items/" + itemId + "/PlaybackInfo", { userId: settings.userId }),
      {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          UserId: settings.userId,
          EnableDirectPlay: true,
          EnableDirectStream: true,
          EnableTranscoding: true,
          AllowVideoStreamCopy: true,
          AllowAudioStreamCopy: true,
          MaxStreamingBitrate: 120000000
        }),
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000)
      }
    );
    if (!response.ok) return null;
    return await response.json() as JellyfinPlaybackInfo;
  } catch {
    return null;
  }
}

function primaryImageUrl(item: JellyfinItem): string | null {
  if (!item.ImageTags?.Primary || !UUID.test(item.Id)) return null;
  return "/api/jellyfin/proxy/Items/" + item.Id + "/Images/Primary?maxWidth=500";
}

function isJapanese(item: JellyfinItem): boolean {
  return item.OriginalLanguage?.toLowerCase() === "ja" ||
    item.Genres?.some((genre) => /anime/i.test(genre)) === true;
}

function includeCategory(item: JellyfinItem, category: string): boolean {
  const genres = item.Genres || [];
  const animated = genres.some((genre) => /animation|anime|cartoon/i.test(genre));
  if (category === "movie") return item.Type === "Movie";
  if (category === "series") return item.Type === "Series";
  if (category === "documentary") return genres.some((genre) => /documentary/i.test(genre));
  if (category === "anime") return (item.Type === "Movie" || item.Type === "Series") && animated && isJapanese(item);
  if (category === "cartoon") return (item.Type === "Movie" || item.Type === "Series") && animated && !isJapanese(item);
  return false;
}

export function mapJellyfinSearchItem(item: JellyfinItem) {
  if (!UUID.test(item.Id) || !item.Name) return null;
  return {
    id: "jellyfin:" + item.Id,
    source: "jellyfin" as const,
    mediaType: item.Type === "Series" ? "tv" as const : "movie" as const,
    title: item.Name,
    year: item.ProductionYear ? String(item.ProductionYear) : "",
    overview: item.Overview || "Available in your connected Jellyfin library.",
    poster: primaryImageUrl(item),
    rating: typeof item.CommunityRating === "number" ? item.CommunityRating : null,
    directAvailable: item.Type === "Movie" || item.Type === "Series"
  };
}

export async function searchJellyfin(query: string, category: string, limit = 12) {
  const settings = config();
  const clean = query.trim().slice(0, 100);
  if (!settings || !clean) return [];

  const response = await jellyfinGet<JellyfinItemsResponse>(
    "Users/" + settings.userId + "/Items",
    {
      searchTerm: clean,
      recursive: "true",
      includeItemTypes: "Movie,Series",
      limit: String(Math.max(1, Math.min(limit * 3, 60))),
      fields: "Overview,Genres,ProviderIds,MediaSources,ProductionYear",
      enableImages: "true",
      enableTotalRecordCount: "false"
    }
  );

  return (response?.Items || [])
    .filter((item) => includeCategory(item, category))
    .map(mapJellyfinSearchItem)
    .filter((item): item is NonNullable<ReturnType<typeof mapJellyfinSearchItem>> => Boolean(item))
    .slice(0, limit);
}

export async function getJellyfinItem(itemId: string): Promise<JellyfinItem | null> {
  const settings = config();
  if (!settings || !UUID.test(itemId)) return null;
  const item = await jellyfinGet<JellyfinItem>(
    "Users/" + settings.userId + "/Items/" + itemId,
    { fields: "Overview,Genres,MediaSources,MediaStreams,ProviderIds,ProductionYear" }
  );
  return item && UUID.test(item.Id) ? item : null;
}

export async function getJellyfinEpisodes(seriesId: string): Promise<JellyfinItem[]> {
  const settings = config();
  if (!settings || !UUID.test(seriesId)) return [];
  const response = await jellyfinGet<JellyfinItemsResponse>(
    "Shows/" + seriesId + "/Episodes",
    {
      userId: settings.userId,
      fields: "Overview,MediaSources,MediaStreams,ProductionYear",
      isMissing: "false",
      limit: "500",
      sortBy: "ParentIndexNumber,IndexNumber",
      sortOrder: "Ascending"
    }
  );
  return (response?.Items || []).filter((item) => UUID.test(item.Id) && item.Type === "Episode");
}

export async function jellyfinPlaybackUrl(itemId: string): Promise<string | null> {
  if (!UUID.test(itemId)) return null;

  // Jellyfin requires the selected MediaSourceId when requesting its HLS master playlist.
  // Resolve playback info first so multi-version movies and transcoding are handled by Jellyfin.
  const playbackInfo = await getJellyfinPlaybackInfo(itemId);
  const mediaSources = playbackInfo?.MediaSources || [];
  const selectedSource =
    mediaSources.find((source) =>
      Boolean(source.Id) &&
      (source.SupportsDirectPlay || source.SupportsDirectStream || source.SupportsTranscoding)
    ) || mediaSources.find((source) => Boolean(source.Id));

  if (!selectedSource?.Id) return null;

  const params = new URLSearchParams({
    mediaSourceId: selectedSource.Id,
    EnableSubtitlesInManifest: "true"
  });
  if (playbackInfo?.PlaySessionId) params.set("PlaySessionId", playbackInfo.PlaySessionId);

  return "/api/jellyfin/proxy/Videos/" + itemId + "/master.m3u8?" + params.toString();
}

export async function getJellyfinPublicStatus(): Promise<{
  configured: boolean;
  connected: boolean;
  serverName?: string;
  version?: string;
}> {
  const settings = config();
  if (!settings) return { configured: false, connected: false };

  try {
    const response = await fetch(apiUrl("System/Info/Public"), {
      headers: { accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000)
    });
    if (!response.ok) return { configured: true, connected: false };
    const info = await response.json() as { ServerName?: string; Version?: string };
    return {
      configured: true,
      connected: true,
      serverName: info.ServerName,
      version: info.Version
    };
  } catch {
    return { configured: true, connected: false };
  }
}

export function jellyfinProxyRequest(
  pathSegments: string[],
  searchParams: URLSearchParams,
  rangeHeader: string | null
): { url: URL; headers: Headers } | null {
  const settings = config();
  if (!settings || pathSegments.length < 2) return null;
  if (pathSegments.some((part) => !part || part === "." || part === ".." || part.includes("\\") || part.includes("\0"))) {
    return null;
  }

  const first = pathSegments[0];
  const second = pathSegments[1];
  if (!UUID.test(second)) return null;
  const allowed =
    (first === "Videos" && pathSegments.length >= 3) ||
    (first === "Items" && pathSegments[2] === "Images" && pathSegments[3] === "Primary");
  if (!allowed) return null;

  const prefix = settings.baseUrl.pathname.replace(/\/+$/, "");
  const encoded = pathSegments.map((part) => encodeURIComponent(part)).join("/");
  const url = new URL(prefix + "/" + encoded, settings.baseUrl.origin);
  for (const [key, value] of searchParams.entries()) {
    if (/^(api_?key|apikey|token|x-emby-token|authorization)$/i.test(key)) continue;
    if (key.length <= 80 && value.length <= 2048) url.searchParams.append(key, value);
  }
  const headers = authHeaders({ accept: "*/*" });
  if (rangeHeader) headers.set("Range", rangeHeader);
  return { url, headers };
}

export function jellyfinBasePathname(): string {
  return config()?.baseUrl.pathname.replace(/\/+$/, "") || "";
}
