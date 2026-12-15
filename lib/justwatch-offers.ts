export type JustWatchMovieOffer = {
  provider: string;
  url: string;
  availability: "Free" | "With ads" | "Prime Video subscription";
};

type JustWatchContent = {
  title?: string | null;
  originalTitle?: string | null;
  originalReleaseYear?: number | null;
};

type JustWatchRawOffer = {
  monetizationType?: string | null;
  standardWebURL?: string | null;
  package?: { clearName?: string | null } | null;
};

type JustWatchNode = {
  content?: JustWatchContent | null;
  offers?: JustWatchRawOffer[] | null;
};

type JustWatchResponse = {
  data?: {
    popularTitles?: {
      edges?: Array<{ node?: JustWatchNode | null }>;
    };
  };
  errors?: unknown[];
};

const ENDPOINT = "https://apis.justwatch.com/graphql";
const REQUEST_TIMEOUT_MS = 3_000;
const CACHE_TTL_MS = 15 * 60_000;
const cache = new Map<string, { expiresAt: number; offers: JustWatchMovieOffer[] }>();

const SUBSCRIPTION_ONLY = new Set([
  "Now TV",
  "Amazon Prime Video",
  "Amazon Prime Video with Ads",
  "Netflix",
  "Disney Plus",
  "Sky Go",
  "Paramount Plus",
  "Apple TV Plus"
]);
const PRIME_PACKAGES = new Set([
  "Amazon Prime Video",
  "Amazon Prime Video with Ads"
]);

const SEARCH_QUERY = [
  "query SearchItalianMovieOffers($country: Country!, $language: Language!, $search: String!) {",
  "popularTitles(country: $country, first: 6, filter: { searchQuery: $search, objectTypes: [MOVIE] }) {",
  "edges { node { ... on Movie {",
  "content(country: $country, language: $language) { title originalTitle originalReleaseYear }",
  "offers(country: $country, platform: WEB) { monetizationType standardWebURL package { clearName } }",
  "} } } }",
  "}"
].join(" ");

function normalizeTitle(value: string): string {
  return value.toLocaleLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2_048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * Returns JustWatch's Italian, movie-only free/ad-supported offers and
 * the Prime Video subscription offer. These are external provider links,
 * never playable stream URLs. JustWatch's public-site GraphQL interface
 * is undocumented, so failures intentionally degrade to an empty list.
 */
export async function getJustWatchMovieOffers(
  title: string,
  year = ""
): Promise<JustWatchMovieOffer[]> {
  const cleanTitle = title.trim().slice(0, 100);
  if (!cleanTitle) return [];

  const cacheKey = normalizeTitle(cleanTitle) + "|" + year;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.offers.map((offer) => ({ ...offer }));

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": "Mozilla/5.0 (compatible; ALFAMVIES availability lookup)"
      },
      body: JSON.stringify({
        query: SEARCH_QUERY,
        variables: { country: "IT", language: "it", search: cleanTitle }
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (!response.ok) return [];

    const payload = await response.json() as JustWatchResponse;
    if (payload.errors?.length) return [];

    const wantedTitle = normalizeTitle(cleanTitle);
    const wantedYear = Number.parseInt(year, 10);
    const candidates = (payload.data?.popularTitles?.edges || [])
      .map((edge) => edge.node)
      .filter((node): node is JustWatchNode => Boolean(node?.content))
      .filter((node) => {
        const content = node.content!;
        const titles = [content.title, content.originalTitle]
          .filter((value): value is string => Boolean(value))
          .map(normalizeTitle);
        if (!titles.includes(wantedTitle)) return false;
        const candidateYear = Number(content.originalReleaseYear || 0);
        return !wantedYear || !candidateYear || Math.abs(candidateYear - wantedYear) <= 1;
      })
      .sort((a, b) => {
        const aYear = Number(a.content?.originalReleaseYear || 0);
        const bYear = Number(b.content?.originalReleaseYear || 0);
        const aDistance = wantedYear && aYear ? Math.abs(aYear - wantedYear) : 99;
        const bDistance = wantedYear && bYear ? Math.abs(bYear - wantedYear) : 99;
        return aDistance - bDistance;
      });

    const match = candidates[0];
    const byProvider = new Map<string, JustWatchMovieOffer>();
    for (const offer of match?.offers || []) {
      const packageName = offer.package?.clearName?.trim() || "";
      const url = safeHttpsUrl(offer.standardWebURL);
      const monetization = (offer.monetizationType || "").toUpperCase();
      if (!packageName || !url) continue;

      let provider = packageName;
      let availability: JustWatchMovieOffer["availability"] | null = null;
      if ((monetization === "FREE" || monetization === "ADS") && !SUBSCRIPTION_ONLY.has(packageName)) {
        availability = monetization === "ADS" ? "With ads" : "Free";
      } else if (monetization === "FLATRATE" && PRIME_PACKAGES.has(packageName)) {
        provider = "Prime Video";
        availability = "Prime Video subscription";
      }
      if (!availability || byProvider.has(provider)) continue;
      byProvider.set(provider, { provider, url, availability });
    }

    const order: Record<JustWatchMovieOffer["availability"], number> = {
      Free: 0,
      "With ads": 1,
      "Prime Video subscription": 2
    };
    const offers = [...byProvider.values()]
      .sort((a, b) => order[a.availability] - order[b.availability] || a.provider.localeCompare(b.provider))
      .slice(0, 8);

    if (cache.size > 200) cache.clear();
    cache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, offers });
    return offers.map((offer) => ({ ...offer }));
  } catch {
    return [];
  }
}
